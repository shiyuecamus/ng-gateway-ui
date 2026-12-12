import type {
  MonitorClientMessage,
  MonitorDeviceSnapshot,
  MonitorPointEntry,
  MonitorServerMessage,
  MonitorUpdateHint,
} from '@vben/types';

import { nextTick, shallowRef, triggerRef } from 'vue';

import { requestId as newRequestId } from '../request-id';
import { useGatewayWs } from './use-gateway-ws';

const MAX_U64 = 18_446_744_073_709_551_615n;

interface DeviceCursor {
  activationGeneration: bigint;
  version: bigint;
}

function parseDecimalU64(raw: unknown, field: string): bigint {
  if (typeof raw !== 'string' || /^(?:0|[1-9]\d*)$/.test(raw) === false) {
    throw new Error(`Invalid unsigned decimal ${field}`);
  }
  const value = BigInt(raw);
  if (value < 0n || value > MAX_U64) {
    throw new Error(`Out-of-range unsigned decimal ${field}`);
  }
  return value;
}

function isPlainRecord(
  value: unknown,
): value is Record<string, MonitorPointEntry | undefined> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const qualityStates = new Set(['good', 'invalid', 'questionable', 'unknown']);
const timeStates = new Set([
  'invalid',
  'notBound',
  'notObserved',
  'notProvided',
  'partial',
  'provided',
  'uninterpreted',
]);

function timestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function decimalEpoch(value: unknown) {
  return (
    value === null ||
    (typeof value === 'string' &&
      /^(?:0|[1-9]\d{0,19})$/.test(value) &&
      (value.length < 20 || value <= '18446744073709551615'))
  );
}

function rawQuality(raw: MonitorPointEntry['source_quality']['raw']) {
  return (
    raw === null ||
    (raw &&
      typeof raw.protocol === 'string' &&
      Number.isInteger(raw.bit_len) &&
      raw.bit_len >= 0 &&
      raw.bit_len <= 65_535 &&
      Array.isArray(raw.bytes) &&
      raw.bit_len <= raw.bytes.length * 8 &&
      raw.bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255))
  );
}

function nullableBoolean(value: unknown) {
  return value === null || typeof value === 'boolean';
}

function validClock(clock: MonitorPointEntry['time_quality']) {
  return (
    clock === null ||
    (clock &&
      qualityStates.has(clock.validity) &&
      rawQuality(clock.raw) &&
      nullableBoolean(clock.clock_failure) &&
      nullableBoolean(clock.clock_not_synchronized) &&
      nullableBoolean(clock.leap_seconds_known) &&
      nullableBoolean(clock.substituted) &&
      nullableBoolean(clock.summer_time) &&
      (clock.accuracy === null ||
        (Number.isInteger(clock.accuracy) &&
          clock.accuracy >= 0 &&
          clock.accuracy <= 255)))
  );
}

function validDataTime(data: MonitorPointEntry['data_time']) {
  if (data === null) return true;
  if (
    !data ||
    !timestamp(data.time) ||
    !['gatewayReceived', 'gatewayStateChanged', 'source'].includes(data.origin)
  )
    return false;
  const fallback = data.fallback;
  return (
    fallback === null ||
    (fallback &&
      (fallback.kind === 'unavailable'
        ? timeStates.has(fallback.status)
        : ['clockFailure', 'invalid', 'unsynchronized'].includes(
            fallback.kind,
          )))
  );
}

function validValue(sample: MonitorPointEntry) {
  const { value, value_type: kind } = sample;
  if (kind === null || value === null) return kind === null && value === null;
  switch (kind) {
    case 0: {
      return typeof value === 'boolean';
    }
    case 1:
    case 2:
    case 3:
    case 4:
    case 5:
    case 6: {
      const bits = 8 * 2 ** Math.floor((kind - 1) / 2);
      const signed = kind % 2 === 1;
      return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= (signed ? -(2 ** (bits - 1)) : 0) &&
        value < 2 ** (signed ? bits - 1 : bits)
      );
    }
    case 7:
    case 8:
    case 13:
    case 14: {
      if (
        typeof value !== 'string' ||
        value.length > 40 ||
        !/^(?:0|-?[1-9]\d*)$/.test(value)
      )
        return false;
      const n = BigInt(value);
      if (kind === 8) return n >= 0n && n <= MAX_U64;
      const bound = kind === 14 ? 1n << 127n : 1n << 63n;
      return n >= -bound && n < bound;
    }
    case 9:
    case 10: {
      return typeof value === 'number'
        ? Number.isFinite(value)
        : typeof value === 'object' &&
            typeof value.ieee754_bits === 'string' &&
            (kind === 9 ? /^[0-9a-f]{8}$/ : /^[0-9a-f]{16}$/).test(
              value.ieee754_bits,
            );
    }
    case 11: {
      return typeof value === 'string';
    }
    case 12: {
      return typeof value === 'string' && /^(?:[0-9a-f]{2})*$/.test(value);
    }
    default: {
      return false;
    }
  }
}

function validatePointMap(
  map: unknown,
  label: string,
): Record<string, MonitorPointEntry | undefined> {
  if (!isPlainRecord(map)) throw new Error(`Invalid monitor ${label} map`);
  for (const [key, entry] of Object.entries(map)) {
    if (
      !entry ||
      !Number.isInteger(entry.point_id) ||
      entry.point_key !== key ||
      !validValue(entry) ||
      !['freshness', 'observation'].includes(entry.update_kind) ||
      !['current', 'recovering', 'stale', 'unknown'].includes(
        entry.freshness,
      ) ||
      !entry.source_quality ||
      !qualityStates.has(entry.source_quality.validity) ||
      !nullableBoolean(entry.source_quality.test) ||
      !rawQuality(entry.source_quality.raw) ||
      !validClock(entry.time_quality) ||
      !timeStates.has(entry.source_time_status) ||
      !(entry.source_time === null || timestamp(entry.source_time)) ||
      !(entry.received_time === null || timestamp(entry.received_time)) ||
      !timestamp(entry.state_changed_at) ||
      !validDataTime(entry.data_time) ||
      !(
        entry.protocol_time === null ||
        (entry.protocol_time &&
          ['datasetStateChanged', 'reportCreated', 'upstreamServer'].includes(
            entry.protocol_time.kind,
          ) &&
          timestamp(entry.protocol_time.time))
      ) ||
      !entry.origin ||
      !(
        entry.origin.source_id === null ||
        typeof entry.origin.source_id === 'string'
      ) ||
      !decimalEpoch(entry.origin.source_epoch) ||
      !decimalEpoch(entry.origin.config_epoch) ||
      !decimalEpoch(entry.origin.session_epoch)
    )
      throw new Error(`Malformed monitor sample for ${label}.${key}`);
  }
  return map;
}

function validateRemovedKeys(raw: unknown, label: string): string[] {
  if (
    !Array.isArray(raw) ||
    raw.some((item) => typeof item !== 'string' || item.length === 0)
  ) {
    throw new Error(`Invalid removed key list for ${label}`);
  }
  return raw;
}

type PointMap = MonitorDeviceSnapshot['telemetry'];

interface PointPatch {
  target: PointMap;
  upserts: PointMap;
  removed: string[];
}

function writablePointMap(points: PointMap): PointMap {
  return Object.assign(Object.create(null), points);
}

export function useMonitorWs() {
  const snapshots = shallowRef<Map<number, MonitorDeviceSnapshot>>(new Map());
  const subscribedDeviceIds = shallowRef<number[]>([]);
  const updateHints = shallowRef<MonitorUpdateHint[]>([]);
  let channelId: number | undefined;
  let subscriptionId = '';
  let baselineDevices = new Set<number>();
  let deviceCursors = new Map<number, DeviceCursor>();
  // Stream currency is distinct from the quality/freshness reported by the gateway.
  const baselineAccepted = shallowRef(false);

  const { status, lastError, connect, disconnect, sendMessage, ping } =
    useGatewayWs<MonitorServerMessage, MonitorClientMessage>({
      endpoint: 'monitor',
      onConnected() {
        baselineAccepted.value = false;
        if (subscribedDeviceIds.value.length > 0) sendSubscription();
      },
      onDisconnected() {
        baselineAccepted.value = false;
        triggerRef(snapshots);
      },
      onBatch(messages) {
        return applyBatchAtomically(messages);
      },
      onMessage(message) {
        handleControlMessage(message);
      },
    });

  function sendSubscription() {
    subscriptionId = newRequestId();
    baselineDevices = new Set();
    deviceCursors = new Map();
    sendMessage({
      type: 'subscribe',
      channel_id: channelId,
      device_ids: [...subscribedDeviceIds.value],
      request_id: subscriptionId,
    });
  }
  function subscribe(ids: number | number[], channel?: number) {
    channelId = channel;
    subscribedDeviceIds.value = Array.isArray(ids) ? [...new Set(ids)] : [ids];
    snapshots.value = new Map();
    updateHints.value = [];
    baselineAccepted.value = false;
    sendSubscription();
  }
  function unsubscribe() {
    subscriptionId = newRequestId();
    baselineDevices = new Set();
    deviceCursors = new Map();
    subscribedDeviceIds.value = [];
    snapshots.value = new Map();
    updateHints.value = [];
    baselineAccepted.value = false;
    sendMessage({ type: 'unsubscribe', request_id: subscriptionId });
  }

  function handleControlMessage(message: MonitorServerMessage) {
    switch (message.type) {
      case 'error': {
        baselineAccepted.value = false;
        break;
      }
      case 'pong':
      case 'subscribed': {
        break;
      }
      default: {
        throw new Error('Unexpected non-batch monitor message');
      }
    }
  }

  /**
   * Validate and stage every item in a server batch before mutating reactive UI state or cursors.
   *
   * Any malformed payload, missing baseline, activation generation mismatch, or delta version gap
   * throws BEFORE committing, leaving the previously accepted view and cursors untouched so
   * `useGatewayWs` refuses to ACK and triggers full snapshot recovery (P06.19).
   */
  async function applyBatchAtomically(messages: MonitorServerMessage[]) {
    const stagedSnapshots = new Map(snapshots.value);
    const stagedCursors = new Map(deviceCursors);
    const stagedBaseline = new Set(baselineDevices);
    const stagedHints: MonitorUpdateHint[] = [];
    const patches: PointPatch[] = [];
    let mutated = false;

    for (const message of messages) {
      if (message.type !== 'delta' && message.type !== 'snapshot') {
        throw new Error('Unexpected message in a monitor batch');
      }
      if (typeof message.request_id !== 'string' || !message.request_id) {
        throw new Error('Missing monitor subscription identity');
      }
      if (message.request_id !== subscriptionId) continue;
      const meta = message.meta;
      if (
        !meta ||
        !Number.isInteger(meta.id) ||
        !subscribedDeviceIds.value.includes(meta.id) ||
        !Number.isInteger(meta.channel_id) ||
        (channelId !== undefined && meta.channel_id !== channelId) ||
        typeof meta.device_name !== 'string' ||
        (message.last_update !== null &&
          typeof message.last_update !== 'string')
      ) {
        throw new Error(
          'Invalid device metadata in current monitor subscription',
        );
      }
      const deviceId = meta.id;
      switch (message.type) {
        case 'delta': {
          const actGen = parseDecimalU64(
            message.activation_generation,
            'activation_generation',
          );
          const baseVersion = parseDecimalU64(
            message.base_version,
            'base_version',
          );
          const nextVersion = parseDecimalU64(message.version, 'version');
          const currentSnapshot = stagedSnapshots.get(deviceId);
          const currentCursor = stagedCursors.get(deviceId);
          if (
            !currentSnapshot ||
            !currentCursor ||
            currentCursor.activationGeneration !== actGen ||
            currentCursor.version !== baseVersion ||
            nextVersion <= baseVersion
          ) {
            throw new Error(
              `Monitor delta version gap for device ${deviceId}: expected (${currentCursor?.activationGeneration ?? 'none'}, ${currentCursor?.version ?? 'none'}), got (${actGen}, ${baseVersion}->${nextVersion})`,
            );
          }
          const telemetryUpserts = validatePointMap(
            message.telemetry_upserts,
            'telemetry_upserts',
          );
          if (
            !message.attributes_upserts ||
            typeof message.attributes_upserts !== 'object'
          ) {
            throw new Error('Missing delta attributes_upserts');
          }
          const clientUpserts = validatePointMap(
            message.attributes_upserts.client,
            'attributes_upserts.client',
          );
          const sharedUpserts = validatePointMap(
            message.attributes_upserts.shared,
            'attributes_upserts.shared',
          );
          const serverUpserts = validatePointMap(
            message.attributes_upserts.server,
            'attributes_upserts.server',
          );
          const removedTelemetry = validateRemovedKeys(
            message.removed_telemetry,
            'removed_telemetry',
          );
          if (
            !message.removed_attributes ||
            typeof message.removed_attributes !== 'object'
          ) {
            throw new Error('Missing delta removed_attributes');
          }
          const removedClient = validateRemovedKeys(
            message.removed_attributes.client,
            'removed_attributes.client',
          );
          const removedShared = validateRemovedKeys(
            message.removed_attributes.shared,
            'removed_attributes.shared',
          );
          const removedServer = validateRemovedKeys(
            message.removed_attributes.server,
            'removed_attributes.server',
          );

          patches.push(
            {
              target: currentSnapshot.telemetry,
              upserts: telemetryUpserts,
              removed: removedTelemetry,
            },
            {
              target: currentSnapshot.clientAttributes,
              upserts: clientUpserts,
              removed: removedClient,
            },
            {
              target: currentSnapshot.sharedAttributes,
              upserts: sharedUpserts,
              removed: removedShared,
            },
            {
              target: currentSnapshot.serverAttributes,
              upserts: serverUpserts,
              removed: removedServer,
            },
          );
          stagedSnapshots.set(deviceId, {
            ...currentSnapshot,
            deviceName: meta.device_name,
            channelId: meta.channel_id,
            activationGeneration: message.activation_generation,
            version: message.version,
            lastUpdate: message.last_update ?? currentSnapshot.lastUpdate,
          });
          stagedCursors.set(deviceId, {
            activationGeneration: actGen,
            version: nextVersion,
          });
          stagedHints.push(
            {
              deviceId,
              dataType: 'telemetry',
              keys: Object.keys(telemetryUpserts),
              removedKeys: removedTelemetry,
            },
            {
              deviceId,
              dataType: 'attributes',
              scope: 'client',
              keys: Object.keys(clientUpserts),
              removedKeys: removedClient,
            },
            {
              deviceId,
              dataType: 'attributes',
              scope: 'shared',
              keys: Object.keys(sharedUpserts),
              removedKeys: removedShared,
            },
            {
              deviceId,
              dataType: 'attributes',
              scope: 'server',
              keys: Object.keys(serverUpserts),
              removedKeys: removedServer,
            },
          );
          mutated = true;
          break;
        }
        case 'snapshot': {
          const actGen = parseDecimalU64(
            message.activation_generation,
            'activation_generation',
          );
          const version = parseDecimalU64(message.version, 'version');
          const telemetry = validatePointMap(message.telemetry, 'telemetry');
          if (!message.attributes || typeof message.attributes !== 'object') {
            throw new Error('Missing snapshot attributes');
          }
          const client = validatePointMap(
            message.attributes.client,
            'attributes.client',
          );
          const shared = validatePointMap(
            message.attributes.shared,
            'attributes.shared',
          );
          const server = validatePointMap(
            message.attributes.server,
            'attributes.server',
          );
          stagedSnapshots.set(deviceId, {
            deviceId,
            deviceName: message.meta.device_name,
            channelId: message.meta.channel_id,
            activationGeneration: message.activation_generation,
            version: message.version,
            telemetry: writablePointMap(telemetry),
            clientAttributes: writablePointMap(client),
            sharedAttributes: writablePointMap(shared),
            serverAttributes: writablePointMap(server),
            lastUpdate: message.last_update ?? '',
          });
          stagedCursors.set(deviceId, {
            activationGeneration: actGen,
            version,
          });
          stagedBaseline.add(deviceId);
          stagedHints.push(
            {
              deviceId,
              dataType: 'telemetry',
              keys: Object.keys(telemetry),
              fullReplace: true,
            },
            {
              deviceId,
              dataType: 'attributes',
              scope: 'client',
              keys: Object.keys(client),
              fullReplace: true,
            },
            {
              deviceId,
              dataType: 'attributes',
              scope: 'shared',
              keys: Object.keys(shared),
              fullReplace: true,
            },
            {
              deviceId,
              dataType: 'attributes',
              scope: 'server',
              keys: Object.keys(server),
              fullReplace: true,
            },
          );
          mutated = true;
          break;
        }
        default: {
          throw new Error('Unknown monitor message');
        }
      }
    }

    if (!mutated) return;

    // All validation is complete. Targets are plain null-prototype records owned
    // by this subscription; applying touched keys invokes no reactive setters.
    for (const { target, upserts, removed } of patches) {
      for (const key of removed) Reflect.deleteProperty(target, key);
      for (const [key, value] of Object.entries(upserts)) target[key] = value;
    }
    // Atomic single commit of all staged state before Vue flush and WS ACK.
    snapshots.value = stagedSnapshots;
    deviceCursors = stagedCursors;
    baselineDevices = stagedBaseline;
    baselineAccepted.value =
      subscribedDeviceIds.value.length > 0 &&
      subscribedDeviceIds.value.every((id) => baselineDevices.has(id));
    updateHints.value = stagedHints;
    triggerRef(snapshots);
    await nextTick();
  }

  return {
    status,
    lastError,
    baselineAccepted,
    snapshots,
    updateHints,
    subscribedDeviceIds,
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    ping,
  };
}
