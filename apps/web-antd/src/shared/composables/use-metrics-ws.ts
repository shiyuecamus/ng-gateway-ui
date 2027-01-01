import type { MetricsRequest } from '@vben/types/generated/ws-metrics-request';
import type { WsMetricsView } from '@vben/types/generated/ws-metrics-view';
import type {
  ChannelStatsSnapshot,
  DeviceStatsSnapshot,
  GatewayStatusSnapshot,
  MetricsScope,
  MetricsSubscribeMessage,
  NorthwardAppStatsSnapshot,
  TrendPoint,
} from '@vben/types/metrics';

import { computed, nextTick, shallowRef } from 'vue';

import { $t } from '@vben/locales';
import { clamp } from '@vben/utils';

import { requestId as newRequestId } from '../request-id';
import { validateMetrics } from './metrics-validation';
import { useGatewayWs, validStreamId } from './use-gateway-ws';

type MetricsScopeId<S extends MetricsScope> = S extends 'global'
  ? undefined
  : number;

interface MetricsView {
  previousCounters:
    | undefined
    | {
        at: number;
        errors: bigint;
        failed: bigint;
        received: bigint;
        routed: bigint;
        sent: bigint;
        succeeded: bigint;
        timedOut: bigint;
        total: bigint;
      };

  lastMessageTs: number;
  snapshot: GatewayStatusSnapshot | null;
  channelSnapshot: ChannelStatsSnapshot | null;
  appSnapshot: NorthwardAppStatsSnapshot | null;
  channelSnapshotTs: number;
  appSnapshotTs: number;
  networkTxBps: number;
  networkRxBps: number;
  collectorCyclesPerSec: number;
  collectorSuccessRate: number;
  northwardRoutedPerSec: number;
  northwardErrorsPerSec: number;
  trendCpu: TrendPoint[];
  trendMem: TrendPoint[];
  trendDisk: TrendPoint[];
  trendTx: TrendPoint[];
  trendRx: TrendPoint[];
  trendCollectorMs: TrendPoint[];
  rowsByDeviceId: Map<number, DeviceStatsSnapshot>;
}

function emptyView(): MetricsView {
  return {
    previousCounters: undefined,
    lastMessageTs: 0,
    snapshot: null,
    channelSnapshot: null,
    appSnapshot: null,
    channelSnapshotTs: 0,
    appSnapshotTs: 0,
    networkTxBps: 0,
    networkRxBps: 0,
    collectorCyclesPerSec: 0,
    collectorSuccessRate: 0,
    northwardRoutedPerSec: 0,
    northwardErrorsPerSec: 0,
    trendCpu: [],
    trendMem: [],
    trendDisk: [],
    trendTx: [],
    trendRx: [],
    trendCollectorMs: [],
    rowsByDeviceId: new Map(),
  };
}

function pushPoint(
  buf: TrendPoint[],
  p: TrendPoint,
  maxLen: number,
  windowMs: number,
): TrendPoint[] {
  const cutoff = p.ts - windowMs;
  let next = buf.filter((x) => x.ts >= cutoff);
  next.push(p);
  if (next.length > maxLen) next = next.slice(next.length - maxLen);
  return next;
}

/**
 * Unified `/api/ws/metrics` client.
 *
 * - `subscribeGlobal()` for dashboard (gateway overview)
 * - `subscribeDevice(channelId)` for southward channel per-device observability
 *
 * The server side protocol is implemented in `ng-gateway-web/src/api/boot/ws/metrics/mod.rs`.
 */
export function useMetricsWs(options?: {
  intervalMs?: number;
  /**
   * Number of trend points to keep (sliding window).
   * 60 = ~1 minute at 1s updates.
   */
  trendPoints?: number;
}) {
  const intervalMs = clamp(options?.intervalMs ?? 1000, 200, 5000);
  const trendPoints = clamp(options?.trendPoints ?? 60, 30, 600);
  const trendWindowMs = 60_000;
  // One connection can keep multiple active subscriptions (at most one per scope).
  const subscriptions = shallowRef<
    Array<{
      id?: number;
      intervalMs?: number;
      requestId: string;
      scope: MetricsScope;
    }>
  >([]);
  // The most recent subscription selection is exposed for the current page.
  const subscribed = shallowRef<null | { id?: number; scope: MetricsScope }>(
    null,
  );

  const subscribedChannelId = shallowRef<number | undefined>();
  const view = shallowRef(emptyView());
  const accepted = new Map<
    MetricsScope,
    { id: string; lastTs?: number; recent: Set<string>; requestId: string }
  >();
  const {
    status,
    isConnected,
    lastError,
    lastPongAt,
    lastPongRttMs,
    connect,
    disconnect,
    sendMessage,
    ping,
  } = useGatewayWs<WsMetricsView, MetricsRequest>({
    endpoint: 'metrics',
    onConnected() {
      accepted.clear();
      for (const sub of subscriptions.value) {
        sub.requestId = newRequestId();
        sendMessage({
          type: 'subscribe',
          request_id: sub.requestId,
          scope: sub.scope,
          id: sub.id,
          interval_ms: String(Math.trunc(sub.intervalMs ?? intervalMs)),
        });
      }
    },
    onDisconnected() {
      accepted.clear();
      view.value = emptyView();
    },
    onSubscribed(message) {
      const sub = subscriptions.value.find(
        (item) => item.requestId === message.request_id,
      );
      if (!sub) return;
      if (
        !validStreamId(message.subscription_id) ||
        message.scope !== sub.scope ||
        message.id !== (sub.id ?? null) ||
        accepted.has(sub.scope)
      )
        throw new Error('Invalid metrics subscription');
      accepted.set(sub.scope, {
        id: message.subscription_id,
        recent: new Set(),
        requestId: sub.requestId,
      });
    },
    async applyBatch(messages, current) {
      const latest = new Set(subscriptions.value.map((sub) => sub.requestId));
      if (messages.every((message) => !latest.has(message.request_id)))
        return null;
      const scopes = new Set<MetricsScope>();
      const transfers = new Set<string>();
      const records = messages.map((message) => {
        const sub = subscriptions.value.find(
          (item) => item.scope === message.scope,
        );
        const binding = accepted.get(message.scope);
        if (
          !binding ||
          !sub ||
          binding.id !== message.subscription_id ||
          binding.requestId !== message.request_id ||
          sub.requestId !== message.request_id ||
          sub.id !== ('id' in message ? message.id : undefined) ||
          !validStreamId(message.transfer_id) ||
          binding.recent.has(message.transfer_id) ||
          scopes.has(message.scope) ||
          transfers.has(message.transfer_id)
        ) {
          throw new Error('Mixed or obsolete metrics transfer');
        }
        scopes.add(message.scope);
        transfers.add(message.transfer_id);
        const ts = validateMetrics(message);
        if (binding.lastTs !== undefined && ts <= binding.lastTs)
          throw new Error('Non-increasing metrics timestamp');
        return { message, ts, binding };
      });
      const previous = view.value;
      const next = { ...previous };
      for (const { message, ts } of records) {
        switch (message.scope) {
          case 'app': {
            next.appSnapshot = message.data;
            next.appSnapshotTs = ts;
            break;
          }
          case 'channel': {
            next.channelSnapshot = message.data;
            next.channelSnapshotTs = ts;
            break;
          }
          case 'device': {
            next.rowsByDeviceId = new Map(
              message.data.rows.map((row) => [row.device_id, row]),
            );
            break;
          }
          case 'global': {
            applyGlobalSnapshot(next, ts, message.data);
            break;
          }
        }
        next.lastMessageTs = Math.max(next.lastMessageTs, ts);
      }
      if (!current()) return null;
      view.value = next;
      try {
        await nextTick();
      } catch (error) {
        if (current()) view.value = previous;
        throw error;
      }
      if (
        !current() ||
        view.value !== next ||
        records.some(
          ({ binding, message }) => accepted.get(message.scope) !== binding,
        )
      )
        return null;
      const receipts = records.map(({ message, binding, ts }) => {
        binding.lastTs = ts;
        binding.recent.add(message.transfer_id);
        // The time watermark also rejects old snapshots after this replay window rolls.
        if (binding.recent.size > 128) {
          const oldest = binding.recent.values().next();
          if (!oldest.done) binding.recent.delete(oldest.value);
        }
        return {
          transfer_id: message.transfer_id,
          part: 0,
          state: 'applied' as const,
        };
      });
      return {
        receipts,
        baseline: subscriptions.value.every(
          (sub) => accepted.get(sub.scope)?.lastTs !== undefined,
        ),
      };
    },
  });

  function subscribe<S extends MetricsScope>(
    scope: S,
    id: MetricsScopeId<S>,
    intervalOverrideMs?: number,
  ): void {
    subscribed.value = { scope, id };

    // Maintain "at most one per scope" subscription list.
    const next = [...subscriptions.value];
    const idx = next.findIndex((s) => s.scope === scope);
    const interval = intervalOverrideMs ?? intervalMs;
    const requestId = newRequestId();
    const previous = idx === -1 ? undefined : next[idx];
    if (previous && previous.id !== id)
      sendMessage({
        type: 'unsubscribe',
        scope: previous.scope,
        id: previous.id,
        request_id: newRequestId(),
      });
    if (idx === -1) {
      next.push({ scope, id, intervalMs: interval, requestId });
    } else {
      next[idx] = { scope, id, intervalMs: interval, requestId };
    }
    subscriptions.value = next;

    accepted.delete(scope);
    const changed = { ...view.value };
    switch (scope) {
      case 'app': {
        changed.appSnapshot = null;
        changed.appSnapshotTs = 0;
        break;
      }
      case 'channel': {
        changed.channelSnapshot = null;
        changed.channelSnapshotTs = 0;
        break;
      }
      case 'device': {
        subscribedChannelId.value = id;
        changed.rowsByDeviceId = new Map();
        break;
      }
      case 'global': {
        const {
          appSnapshot,
          appSnapshotTs,
          channelSnapshot,
          channelSnapshotTs,
          rowsByDeviceId,
        } = changed;
        Object.assign(changed, emptyView(), {
          appSnapshot,
          appSnapshotTs,
          channelSnapshot,
          channelSnapshotTs,
          rowsByDeviceId,
        });
        break;
      }
    }
    view.value = changed;
    const msg: MetricsSubscribeMessage = {
      type: 'subscribe',
      request_id: requestId,
      scope,
      id,
      interval_ms: String(Math.trunc(interval)),
    };
    sendMessage(msg);
  }

  function subscribeGlobal(intervalOverrideMs?: number) {
    subscribe('global', undefined, intervalOverrideMs);
  }

  function subscribeChannel(channelId: number, intervalOverrideMs?: number) {
    subscribe('channel', channelId, intervalOverrideMs);
  }

  function subscribeApp(appId: number, intervalOverrideMs?: number) {
    subscribe('app', appId, intervalOverrideMs);
  }

  function subscribeDevice(channelId: number, intervalOverrideMs?: number) {
    subscribe('device', channelId, intervalOverrideMs);
  }

  function unsubscribe() {
    subscribed.value = null;
    subscriptions.value = [];
    subscribedChannelId.value = undefined;
    accepted.clear();
    view.value = emptyView();
    sendMessage({ type: 'unsubscribe', request_id: newRequestId() });
  }

  function applyGlobalSnapshot(
    next: MetricsView,
    ts: number,
    data: GatewayStatusSnapshot,
  ) {
    next.snapshot = data;

    const metrics = data.metrics;
    const collector = data.collector_metrics;
    const northward = data.northward_metrics;
    const system = data.system_info;
    const counters = {
      at: ts,
      errors: BigInt(northward.routing_errors),
      failed: BigInt(collector.failed_collections),
      received: BigInt(metrics.network_bytes_received),
      routed: BigInt(northward.total_data_routed),
      sent: BigInt(metrics.network_bytes_sent),
      succeeded: BigInt(collector.successful_collections),
      timedOut: BigInt(collector.timeout_collections),
      total: BigInt(collector.total_collections),
    };
    const previous = next.previousCounters;
    if (previous && ts > previous.at) {
      const seconds = Math.max(0.05, (ts - previous.at) / 1000);
      next.networkTxBps = Math.max(
        0,
        Number(counters.sent - previous.sent) / seconds,
      );
      next.networkRxBps = Math.max(
        0,
        Number(counters.received - previous.received) / seconds,
      );
      next.collectorCyclesPerSec = Math.max(
        0,
        Number(counters.total - previous.total) / seconds,
      );
      next.northwardRoutedPerSec = Math.max(
        0,
        Number(counters.routed - previous.routed) / seconds,
      );
      next.northwardErrorsPerSec = Math.max(
        0,
        Number(counters.errors - previous.errors) / seconds,
      );
      const succeeded = counters.succeeded - previous.succeeded;
      const completed =
        succeeded +
        counters.failed -
        previous.failed +
        counters.timedOut -
        previous.timedOut;
      if (completed > 0n)
        next.collectorSuccessRate = Number(succeeded) / Number(completed);
    }
    next.previousCounters = counters;

    const cpu = Number(system.cpu_usage_percent);
    const mem = Number(system.memory_usage_percent);
    const disk = Number(system.disk_usage_percent);
    const collectorMs = Number(collector.average_collection_time_ms);

    if (Number.isFinite(cpu)) {
      next.trendCpu = pushPoint(
        next.trendCpu,
        { ts, v: cpu },
        trendPoints,
        trendWindowMs,
      );
    }
    if (Number.isFinite(mem)) {
      next.trendMem = pushPoint(
        next.trendMem,
        { ts, v: mem },
        trendPoints,
        trendWindowMs,
      );
    }
    if (Number.isFinite(disk)) {
      next.trendDisk = pushPoint(
        next.trendDisk,
        { ts, v: disk },
        trendPoints,
        trendWindowMs,
      );
    }
    next.trendTx = pushPoint(
      next.trendTx,
      { ts, v: next.networkTxBps / 1024 },
      trendPoints,
      trendWindowMs,
    );
    next.trendRx = pushPoint(
      next.trendRx,
      { ts, v: next.networkRxBps / 1024 },
      trendPoints,
      trendWindowMs,
    );
    if (Number.isFinite(collectorMs)) {
      next.trendCollectorMs = pushPoint(
        next.trendCollectorMs,
        { ts, v: collectorMs },
        trendPoints,
        trendWindowMs,
      );
    }
  }

  const connectionHint = computed(() => {
    switch (status.value) {
      case 'connected': {
        return $t('page.dashboard.gatewayOverview.ws.connected');
      }
      case 'connecting': {
        return $t('page.dashboard.gatewayOverview.ws.connecting');
      }
      case 'reconnecting': {
        return $t('page.dashboard.gatewayOverview.ws.reconnecting');
      }
      default: {
        return $t('page.dashboard.gatewayOverview.ws.disconnected');
      }
    }
  });

  return {
    // connection
    status,
    isConnected,
    connectionHint,
    lastError,
    lastPongAt,
    lastPongRttMs,
    connect,
    disconnect,
    ping,

    // subscription
    subscribed,
    subscriptions,
    subscribe,
    subscribeGlobal,
    subscribeChannel,
    subscribeApp,
    subscribeDevice,
    unsubscribe,

    // global snapshot + derived metrics
    snapshot: computed(() => view.value.snapshot),
    lastMessageTs: computed(() => view.value.lastMessageTs),
    channelSnapshot: computed(() => view.value.channelSnapshot),
    appSnapshot: computed(() => view.value.appSnapshot),
    channelSnapshotTs: computed(() => view.value.channelSnapshotTs),
    appSnapshotTs: computed(() => view.value.appSnapshotTs),
    networkTxBps: computed(() => view.value.networkTxBps),
    networkRxBps: computed(() => view.value.networkRxBps),
    collectorCyclesPerSec: computed(() => view.value.collectorCyclesPerSec),
    collectorSuccessRate: computed(() => view.value.collectorSuccessRate),
    northwardRoutedPerSec: computed(() => view.value.northwardRoutedPerSec),
    northwardErrorsPerSec: computed(() => view.value.northwardErrorsPerSec),

    // trends
    trendCpu: computed(() => view.value.trendCpu),
    trendMem: computed(() => view.value.trendMem),
    trendDisk: computed(() => view.value.trendDisk),
    trendTx: computed(() => view.value.trendTx),
    trendRx: computed(() => view.value.trendRx),
    trendCollectorMs: computed(() => view.value.trendCollectorMs),

    // device rows
    subscribedChannelId,
    rowsByDeviceId: computed(() => view.value.rowsByDeviceId),
  };
}
