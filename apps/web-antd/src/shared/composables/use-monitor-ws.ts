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

function validatePointMap(
  map: unknown,
  label: string,
): Record<string, MonitorPointEntry | undefined> {
  if (!isPlainRecord(map)) {
    throw new Error(`Invalid monitor ${label} map`);
  }
  for (const [key, entry] of Object.entries(map)) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof entry.point_id !== 'number' ||
      typeof entry.point_key !== 'string' ||
      !entry.source_quality ||
      typeof entry.source_quality.validity !== 'string'
    ) {
      throw new Error(`Malformed monitor sample for ${label}.${key}`);
    }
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

function applyPointUpserts(
  existing: Record<string, MonitorPointEntry | undefined>,
  upserts: Record<string, MonitorPointEntry | undefined>,
  removed: string[],
): Record<string, MonitorPointEntry | undefined> {
  const removedSet = new Set(removed);
  const merged: Record<string, MonitorPointEntry | undefined> = {};
  for (const [key, sample] of Object.entries(existing)) {
    if (!removedSet.has(key)) {
      merged[key] = sample;
    }
  }
  for (const [key, sample] of Object.entries(upserts)) {
    merged[key] = sample;
  }
  return merged;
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
    let mutated = false;

    for (const message of messages) {
      switch (message.type) {
        case 'delta': {
          // Stale frames from a superseded subscription are safely ignored without corrupting state.
          if (
            message.request_id !== subscriptionId ||
            !subscribedDeviceIds.value.includes(message.meta?.id)
          ) {
            continue;
          }
          const deviceId = message.meta.id;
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

          stagedSnapshots.set(deviceId, {
            deviceId,
            deviceName: message.meta.device_name,
            channelId: message.meta.channel_id,
            activationGeneration: message.activation_generation,
            version: message.version,
            telemetry: applyPointUpserts(
              currentSnapshot.telemetry,
              telemetryUpserts,
              removedTelemetry,
            ),
            clientAttributes: applyPointUpserts(
              currentSnapshot.clientAttributes,
              clientUpserts,
              removedClient,
            ),
            sharedAttributes: applyPointUpserts(
              currentSnapshot.sharedAttributes,
              sharedUpserts,
              removedShared,
            ),
            serverAttributes: applyPointUpserts(
              currentSnapshot.serverAttributes,
              serverUpserts,
              removedServer,
            ),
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
        case 'error':
        case 'pong':
        case 'subscribed': {
          handleControlMessage(message);
          break;
        }
        case 'snapshot': {
          // Frames for the previous selection cannot repopulate a newly selected device view.
          if (
            message.request_id !== subscriptionId ||
            !subscribedDeviceIds.value.includes(message.meta?.id)
          ) {
            continue;
          }
          const deviceId = message.meta.id;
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
            telemetry: { ...telemetry },
            clientAttributes: { ...client },
            sharedAttributes: { ...shared },
            serverAttributes: { ...server },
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
