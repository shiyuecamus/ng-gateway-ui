import type { WsMetricsRequest } from '../../../../packages/types/src/generated/ws-metrics-request';
import type { WsMetricsView } from '../../../../packages/types/src/generated/ws-metrics-view';

const subscription: WsMetricsRequest = {
  id: 7,
  interval_ms: '200',
  request_id: 'metrics',
  scope: 'channel',
  type: 'subscribe',
};
const legacy: WsMetricsRequest = {
  // @ts-expect-error An interval on the wire is decimal text.
  interval_ms: 200,
  request_id: 'legacy',
  scope: 'global',
  type: 'subscribe',
};
declare const snapshot: Extract<
  WsMetricsView,
  { scope: 'global'; type: 'snapshot' }
>;
const count: string = snapshot.data.metrics.total_collections;
const observedAt: string = snapshot.ts;
// @ts-expect-error A wide counter cannot be treated as a number.
const lossy: number = snapshot.data.metrics.total_collections;
// @ts-expect-error The former mixed-case counter is no longer declared.
const legacyCount = snapshot.data.metrics.totalCollections;
// @ts-expect-error The former mixed-case envelope key is no longer declared.
const legacySnapshot = snapshot.requestId;

void [
  subscription,
  legacy,
  count,
  observedAt,
  lossy,
  legacyCount,
  legacySnapshot,
];
