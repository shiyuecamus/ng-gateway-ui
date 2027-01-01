import type { WsMonitorRequest } from '../../../../packages/types/src/generated/ws-monitor-request';
import type { WsMonitorView } from '../../../../packages/types/src/generated/ws-monitor-view';

const selection: WsMonitorRequest = {
  channel_id: 7,
  selection: { kind: 'page', offset: 0, limit: 20, query: '' },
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

declare const snapshot: Extract<WsMonitorView, { type: 'fragment' }>;
const channelId: number = snapshot.header.meta.channel_id;
declare const change: Extract<
  (typeof snapshot.changes)[number],
  { op: 'upsert' }
>;
const sampleEpoch: null | string = change.sample.origin.source_epoch;
// @ts-expect-error A nested point uses the canonical management field name.
const legacyQuality = change.sample.sourceQuality;
// @ts-expect-error A fragment has no mixed-case update field.
const legacyUpdate = snapshot.header.lastUpdate;
// @ts-expect-error An application receipt cannot be omitted.
const invalidAck: WsMonitorRequest = { type: 'ack', sequence: '1' };
// @ts-expect-error A subscription has to select a range explicitly.
const invalidRange: WsMonitorRequest = {
  type: 'subscribe',
  request_id: '1',
  device_ids: [7],
};
void [invalidAck, invalidRange];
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

type FailureCode = Extract<WsMonitorView, { type: 'device_error' }>['code'];
const gap: FailureCode = 'coverage_gap';
// @ts-expect-error A lost source is never a successful application receipt.
const applied: FailureCode = 'applied';
void [gap, applied];
