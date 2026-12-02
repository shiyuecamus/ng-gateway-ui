import type {
  ChannelStatsSnapshot,
  DeviceRowsPayload,
  DeviceStatsSnapshot,
  GatewayStatusSnapshot,
  MetricsClientMessage,
  MetricsScope,
  MetricsServerMessage,
  MetricsSubscribeMessage,
  NorthwardAppStatsSnapshot,
  TrendPoint,
} from '@vben/types';

import { computed, ref, shallowRef } from 'vue';

import { $t } from '@vben/locales';
import { clamp } from '@vben/utils';

import { requestId as newRequestId } from '../request-id';
import { useGatewayWs } from './use-gateway-ws';

type MetricsScopeId<S extends MetricsScope> = S extends 'global'
  ? undefined
  : number;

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

  // ---- global snapshot (dashboard) ----
  const lastMessageTs = ref<number>(0);
  const snapshot = shallowRef<GatewayStatusSnapshot | null>(null);

  // ---- channel/app snapshots (observability pages) ----
  const channelSnapshot = shallowRef<ChannelStatsSnapshot | null>(null);
  const appSnapshot = shallowRef<NorthwardAppStatsSnapshot | null>(null);
  const channelSnapshotTs = ref<number>(0);
  const appSnapshotTs = ref<number>(0);

  // Derived rates from counters (best-effort, for global snapshot)
  const networkTxBps = ref<number>(0);
  const networkRxBps = ref<number>(0);
  const collectorCyclesPerSec = ref<number>(0);
  const collectorSuccessRate = ref<number>(0);
  const northwardRoutedPerSec = ref<number>(0);
  const northwardErrorsPerSec = ref<number>(0);

  // Trend buffers (sliding window, for global snapshot)
  const trendCpu = shallowRef<TrendPoint[]>([]);
  const trendMem = shallowRef<TrendPoint[]>([]);
  const trendDisk = shallowRef<TrendPoint[]>([]);
  const trendTx = shallowRef<TrendPoint[]>([]);
  const trendRx = shallowRef<TrendPoint[]>([]);
  const trendCollectorMs = shallowRef<TrendPoint[]>([]);

  // ---- device rows (southward channel observability) ----
  const subscribedChannelId = shallowRef<number | undefined>(undefined);
  const rowsByDeviceId = shallowRef<Map<number, DeviceStatsSnapshot>>(
    new Map(),
  );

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
  } = useGatewayWs<MetricsServerMessage, MetricsClientMessage>({
    endpoint: 'metrics',
    onConnected() {
      // Re-subscribe all active subscriptions on reconnect.
      for (const sub of subscriptions.value) {
        const msg: MetricsSubscribeMessage = {
          type: 'subscribe',
          request_id: (sub.requestId = newRequestId()),
          scope: sub.scope,
          id: sub.id,
          interval_ms: String(Math.trunc(sub.intervalMs ?? intervalMs)),
        };
        sendMessage(msg);
      }
    },
    onDisconnected() {
      snapshot.value = null;
      channelSnapshot.value = null;
      appSnapshot.value = null;
      rowsByDeviceId.value = new Map();
      lastMessageTs.value = 0;
      previousCounters = undefined;
    },
    onMessage(msg) {
      handleServerMessage(msg);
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

    // Reset scope-specific state on (re)subscribe.
    switch (scope) {
      case 'app': {
        appSnapshot.value = null;

        break;
      }
      case 'channel': {
        channelSnapshot.value = null;

        break;
      }
      case 'device': {
        subscribedChannelId.value = id;
        rowsByDeviceId.value = new Map();

        break;
      }
      // No default
    }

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
    rowsByDeviceId.value = new Map();
    sendMessage({ type: 'unsubscribe', request_id: newRequestId() });
  }

  let previousCounters:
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

  function applyGlobalSnapshot(ts: number, data: GatewayStatusSnapshot) {
    snapshot.value = data;
    lastMessageTs.value = ts;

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
    const previous = previousCounters;
    if (previous && ts > previous.at) {
      const seconds = Math.max(0.05, (ts - previous.at) / 1000);
      networkTxBps.value = Math.max(
        0,
        Number(counters.sent - previous.sent) / seconds,
      );
      networkRxBps.value = Math.max(
        0,
        Number(counters.received - previous.received) / seconds,
      );
      collectorCyclesPerSec.value = Math.max(
        0,
        Number(counters.total - previous.total) / seconds,
      );
      northwardRoutedPerSec.value = Math.max(
        0,
        Number(counters.routed - previous.routed) / seconds,
      );
      northwardErrorsPerSec.value = Math.max(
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
        collectorSuccessRate.value = Number(succeeded) / Number(completed);
    }
    previousCounters = counters;

    const cpu = Number(system.cpu_usage_percent);
    const mem = Number(system.memory_usage_percent);
    const disk = Number(system.disk_usage_percent);
    const collectorMs = Number(collector.average_collection_time_ms);

    if (Number.isFinite(cpu)) {
      trendCpu.value = pushPoint(
        trendCpu.value,
        { ts, v: cpu },
        trendPoints,
        trendWindowMs,
      );
    }
    if (Number.isFinite(mem)) {
      trendMem.value = pushPoint(
        trendMem.value,
        { ts, v: mem },
        trendPoints,
        trendWindowMs,
      );
    }
    if (Number.isFinite(disk)) {
      trendDisk.value = pushPoint(
        trendDisk.value,
        { ts, v: disk },
        trendPoints,
        trendWindowMs,
      );
    }
    trendTx.value = pushPoint(
      trendTx.value,
      { ts, v: networkTxBps.value / 1024 },
      trendPoints,
      trendWindowMs,
    );
    trendRx.value = pushPoint(
      trendRx.value,
      { ts, v: networkRxBps.value / 1024 },
      trendPoints,
      trendWindowMs,
    );
    if (Number.isFinite(collectorMs)) {
      trendCollectorMs.value = pushPoint(
        trendCollectorMs.value,
        { ts, v: collectorMs },
        trendPoints,
        trendWindowMs,
      );
    }
  }

  function applyDeviceRows(data: DeviceRowsPayload) {
    // Each accepted snapshot replaces the complete row set.
    // Rebuild the map to correctly reflect deletions/offlines.
    const next = new Map<number, DeviceStatsSnapshot>();
    for (const row of data.rows) next.set(row.device_id, row);
    rowsByDeviceId.value = next;
  }

  function applyChannelSnapshot(ts: number, data: ChannelStatsSnapshot) {
    channelSnapshot.value = data;
    channelSnapshotTs.value = ts;
    lastMessageTs.value = ts;
  }

  function applyAppSnapshot(ts: number, data: NorthwardAppStatsSnapshot) {
    appSnapshot.value = data;
    appSnapshotTs.value = ts;
    lastMessageTs.value = ts;
  }

  function handleServerMessage(msg: MetricsServerMessage) {
    switch (msg.type) {
      case 'snapshot': {
        if (
          !subscriptions.value.some(
            (sub) =>
              sub.scope === msg.scope &&
              sub.id === ('id' in msg ? msg.id : undefined) &&
              sub.requestId === msg.request_id,
          )
        )
          return;
        const ts = Number(msg.ts);
        if (!Number.isSafeInteger(ts)) return;
        if (msg.scope === 'global') {
          applyGlobalSnapshot(ts, msg.data);
          return;
        }
        if (msg.scope === 'channel') {
          applyChannelSnapshot(ts, msg.data);
          return;
        }
        if (msg.scope === 'app') {
          applyAppSnapshot(ts, msg.data);
          return;
        }
        if (msg.scope === 'device') {
          applyDeviceRows(msg.data);
        }
        break;
      }
      case 'error':
      case 'pong':
      case 'subscribed':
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
    snapshot,
    lastMessageTs,
    channelSnapshot,
    appSnapshot,
    channelSnapshotTs,
    appSnapshotTs,
    networkTxBps,
    networkRxBps,
    collectorCyclesPerSec,
    collectorSuccessRate,
    northwardRoutedPerSec,
    northwardErrorsPerSec,

    // trends
    trendCpu,
    trendMem,
    trendDisk,
    trendTx,
    trendRx,
    trendCollectorMs,

    // device rows
    subscribedChannelId,
    rowsByDeviceId,
  };
}
