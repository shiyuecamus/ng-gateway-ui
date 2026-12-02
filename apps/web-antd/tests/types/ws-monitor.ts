import type { WsMonitorRequest } from '../../../../packages/types/src/generated/ws-monitor-request';
import type { WsMonitorView } from '../../../../packages/types/src/generated/ws-monitor-view';

const selection: WsMonitorRequest = {
  channel_id: 7,
  device_ids: [13],
  request_id: 'device-selection',
  type: 'subscribe',
};
const clear: WsMonitorRequest = {
  request_id: selection.request_id,
  type: 'unsubscribe',
};
const legacySelection: WsMonitorRequest = {
  // @ts-expect-error A monitor selection uses the canonical snake_case keys.
  deviceIds: [13],
  requestId: 'old',
  type: 'subscribe',
};

declare const snapshot: Extract<WsMonitorView, { type: 'snapshot' }>;
const channelId: number = snapshot.meta.channel_id;
const sampleEpoch: null | string =
  snapshot.telemetry.temperature?.origin.source_epoch ?? null;
// @ts-expect-error A nested point uses the canonical management field name.
const legacyQuality = snapshot.telemetry.temperature?.sourceQuality;
// @ts-expect-error A snapshot no longer exposes the mixed-case update field.
const legacyUpdate = snapshot.lastUpdate;
// @ts-expect-error A source epoch must retain all 64 bits in a decimal string.
const lossyEpoch: null | number = sampleEpoch;

void [
  clear,
  channelId,
  legacySelection,
  legacyQuality,
  legacyUpdate,
  lossyEpoch,
];
