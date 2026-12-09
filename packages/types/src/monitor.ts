import type { WsMonitorRequest } from './generated/ws-monitor-request';
import type { WsMonitorView } from './generated/ws-monitor-view';
import type {
  GatewayWsConnectionStatus,
  WsErrorMessage,
  WsPingMessage,
  WsPongMessage,
} from './ws';

type MonitorSnapshot = Extract<WsMonitorView, { type: 'snapshot' }>;

export type MonitorPointEntry = NonNullable<
  MonitorSnapshot['telemetry'][string]
>;

export type MonitorSourceType = 'attributes' | 'telemetry';

export type MonitorAttributeScope = 'client' | 'server' | 'shared';

export interface MonitorUpdateHint {
  deviceId: number;
  dataType: MonitorSourceType;
  /** For attributes only */
  scope?: MonitorAttributeScope;
  /** Keys included in this update window */
  keys: string[];
  /** Keys removed in this delta or replaced snapshot */
  removedKeys?: string[];
  /** True when a complete snapshot replaced the device key set */
  fullReplace?: boolean;
}

/**
 * Single row in realtime monitor table.
 */
export interface MonitorRow {
  /** Unique row id: `${deviceId}-${sourceType}-${key}` */
  id: string;
  deviceId: number;
  deviceName: string;
  key: string;
  value: unknown;
  valueType?: null | number;
  sourceQuality?: MonitorPointEntry['source_quality']['validity'];
  sourceFacts?: MonitorPointEntry['source_quality'];
  timeFacts?: MonitorPointEntry['time_quality'];
  sourceMode?: 'normal' | 'test' | 'unknown';
  timeValidity?: 'good' | 'invalid' | 'questionable' | 'unknown';
  freshness?: MonitorPointEntry['freshness'];
  sourceTime?: null | string;
  sourceTimeStatus?: MonitorPointEntry['source_time_status'];
  receivedTime?: null | string;
  protocolTime?: MonitorPointEntry['protocol_time'];
  stateChangedAt?: string;
  dataTime?: MonitorPointEntry['data_time'];
  sourceType: MonitorSourceType;
  /**
   * Attribute scope for attributes rows.
   * - telemetry rows: undefined
   * - attributes rows: client/shared/server
   *
   * Used to avoid ambiguity when same key exists in multiple attribute scopes.
   */
  scope?: 'client' | 'server' | 'shared';
}

/**
 * Device-level snapshot maintained on the client.
 */
export interface MonitorDeviceSnapshot {
  deviceId: number;
  deviceName: string;
  channelId: number;
  activationGeneration: string;
  version: string;
  telemetry: MonitorSnapshot['telemetry'];
  clientAttributes: MonitorSnapshot['attributes']['client'];
  sharedAttributes: MonitorSnapshot['attributes']['shared'];
  serverAttributes: MonitorSnapshot['attributes']['server'];
  lastUpdate: string;
}

export type MonitorConnectionStatus = GatewayWsConnectionStatus;

export type MonitorClientMessage = WsMonitorRequest | WsPingMessage;

export type MonitorServerMessage =
  | WsErrorMessage
  | WsMonitorView
  | WsPongMessage;
