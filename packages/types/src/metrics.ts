import type { WsMetricsRequest } from './generated/ws-metrics-request';
import type { WsMetricsView } from './generated/ws-metrics-view';

export type MetricsSubscribeMessage = Extract<
  WsMetricsRequest,
  { type: 'subscribe' }
>;
export type MetricsScope = MetricsSubscribeMessage['scope'];
export type MetricsSnapshotMessage = Extract<
  WsMetricsView,
  { type: 'snapshot' }
>;

export type GatewayStatusSnapshot = Extract<
  MetricsSnapshotMessage,
  { scope: 'global' }
>['data'];
export type ChannelStatsSnapshot = Extract<
  MetricsSnapshotMessage,
  { scope: 'channel' }
>['data'];
export type NorthwardAppStatsSnapshot = Extract<
  MetricsSnapshotMessage,
  { scope: 'app' }
>['data'];
export type DeviceRowsPayload = Extract<
  MetricsSnapshotMessage,
  { scope: 'device' }
>['data'];
export type DeviceStatsSnapshot = DeviceRowsPayload['rows'][number];

export interface TrendPoint {
  ts: number;
  v: number;
}
