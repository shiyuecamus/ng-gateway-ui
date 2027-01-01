import type { MonitorRequest } from '@vben/types/generated/ws-monitor-request';
import type { WsMonitorView } from '@vben/types/generated/ws-monitor-view';
import type { MonitorDeviceSnapshot } from '@vben/types/monitor';

import { computed, nextTick, shallowRef } from 'vue';

import { $t } from '#/locales';

import { requestId as newRequestId } from '../request-id';
import { MonitorProjection } from './monitor-projection';
import { useGatewayWs } from './use-gateway-ws';

type Selection = Extract<MonitorRequest, { type: 'subscribe' }>['selection'];

export function useMonitorWs() {
  const subscribedDeviceIds = shallowRef<number[]>([]);
  const snapshots = shallowRef<ReadonlyMap<number, MonitorDeviceSnapshot>>(
    new Map(),
  );
  const renewing = shallowRef(false);
  const baselineAccepted = computed(
    () =>
      !renewing.value &&
      subscribedDeviceIds.value.length > 0 &&
      snapshots.value.size === subscribedDeviceIds.value.length &&
      subscribedDeviceIds.value.every((id) => snapshots.value.has(id)),
  );
  const matched = shallowRef(0);
  const catchingUp = shallowRef(false);
  let requestId = '';
  let selection: Selection = { kind: 'all' };
  let channelId: number | undefined;
  let projection: MonitorProjection | undefined;
  const awaitingSamples = computed(() => {
    let missing = 0;
    for (const snapshot of snapshots.value.values()) {
      const window = projection?.windows.get(snapshot.deviceId);
      if (window) missing += window.selected - snapshot.observedCount;
    }
    return missing;
  });

  function expireDevices() {
    const expired = projection?.expire();
    if (!expired?.length) return false;
    if (expired.length === subscribedDeviceIds.value.length) {
      // Release the outstanding batch as a selection change. A fragment
      // already on the wire must not reconnect the live transport.
      unsubscribe();
    } else {
      const current = new Map(snapshots.value);
      for (const deviceId of expired) current.delete(deviceId);
      snapshots.value = current;
      catchingUp.value = projection?.catchingUp ?? false;
    }
    lastError.value = {
      code: 'stream_transfer_expired',
      message: $t('authentication.streamTransferExpired'),
    };
    return true;
  }

  function reset() {
    projection = undefined;
    renewing.value = false;
    matched.value = 0;
    snapshots.value = new Map();
    catchingUp.value = false;
  }

  const { status, lastError, connect, disconnect, sendMessage, ping } =
    useGatewayWs<WsMonitorView, MonitorRequest>({
      endpoint: 'monitor',
      onConnected() {
        if (subscribedDeviceIds.value.length > 0) sendSubscription();
      },
      onDisconnected: reset,
      checkProgress: expireDevices,
      onDeviceError(message) {
        if (message.request_id !== requestId) return false;
        if (!projection) throw new Error('Missing subscription grant');
        const changed = projection.deviceFailure(
          message,
          snapshots.value.get(message.device_id)?.version,
        );
        if (!changed) return false;
        const next = new Map(snapshots.value);
        next.delete(message.device_id);
        snapshots.value = next;
        catchingUp.value = projection.catchingUp;
        return true;
      },
      onSubscribed(message) {
        if (message.request_id !== requestId) return;
        if (subscribedDeviceIds.value.length === 0) {
          if (message.devices.length > 0)
            throw new Error('Unexpected active subscription');
          return;
        }
        if (projection) throw new Error('Repeated monitor subscription');
        projection = new MonitorProjection(
          message,
          subscribedDeviceIds.value,
          selection,
          channelId,
        );
        if (renewing.value) {
          const retained = new Map(snapshots.value);
          for (const [id, prior] of retained) {
            const window = projection.windows.get(id);
            if (
              !window ||
              window.channel_id !== prior.channelId ||
              window.activation_generation !== prior.activationGeneration
            )
              retained.delete(id);
          }
          snapshots.value = retained;
        }
        matched.value = message.devices.reduce(
          (n, device) => n + device.matched,
          0,
        );
      },
      async applyBatch(messages, current) {
        const live = projection;
        const first = messages[0]?.header.request_id;
        if (
          typeof first !== 'string' ||
          first.length === 0 ||
          messages.some((m) => m.header.request_id !== first)
        )
          throw new Error('Mixed monitor subscriptions');
        if (first !== requestId) return null;
        if (!live) throw new Error('Missing subscription grant');
        expireDevices();
        if (live !== projection) return null;
        const before = snapshots.value;
        const result = live.accept(messages, before);
        if (!result) {
          // This batch has one atomic receipt. A late part cannot receive an
          // Applied acknowledgement, even alongside an otherwise valid sibling.
          const remaining = subscribedDeviceIds.value.filter((id) =>
            live.active(id),
          );
          if (remaining.length === 0) unsubscribe();
          else {
            subscribedDeviceIds.value = remaining;
            renewing.value = true;
            projection = undefined;
            catchingUp.value = true;
            matched.value = 0;
            sendSubscription();
          }
          lastError.value = {
            code: 'stream_transfer_expired',
            message: $t('authentication.streamTransferExpired'),
          };
          return null;
        }
        if (!current() || live !== projection) return null;
        catchingUp.value = live.catchingUp;
        if (result.snapshots) {
          snapshots.value = result.snapshots;
          try {
            await nextTick();
          } catch (error) {
            if (current() && live === projection) snapshots.value = before;
            throw error;
          }
        }
        if (!current() || live !== projection || first !== requestId)
          return null;
        if (!live.awaitingBaseline) renewing.value = false;
        return {
          receipts: result.receipts,
          baseline: !!result.snapshots && baselineAccepted.value,
        };
      },
    });

  function sendSubscription() {
    lastError.value = null;
    requestId = newRequestId();
    sendMessage({
      type: 'subscribe',
      request_id: requestId,
      channel_id: channelId,
      device_ids: [...subscribedDeviceIds.value],
      selection,
    });
  }

  function subscribe(
    ids: number | number[],
    channel?: number,
    requested?: Selection,
  ) {
    reset();
    const range = requested ?? { kind: 'all' };
    channelId = channel;
    selection =
      range.kind === 'points'
        ? { ...range, point_ids: [...range.point_ids] }
        : { ...range };
    subscribedDeviceIds.value = Array.isArray(ids) ? [...ids] : [ids];
    sendSubscription();
  }

  function unsubscribe() {
    requestId = newRequestId();
    subscribedDeviceIds.value = [];
    reset();
    sendMessage({ type: 'unsubscribe', request_id: requestId });
  }
  return {
    status,
    awaitingSamples,
    lastError,
    baselineAccepted,
    catchingUp,
    matched,
    snapshots,
    subscribedDeviceIds,
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    ping,
  };
}
