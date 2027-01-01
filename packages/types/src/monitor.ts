import type { MonitorSample, MonitorScope } from './generated/ws-monitor-view';

type MonitorSourceType = 'attributes' | 'telemetry';

/**
 * Single row in realtime monitor table.
 */
export interface MonitorRow {
  /** Unique row id `${deviceId}-${sourceType}-${key}` */
  id: string;
  deviceId: number;
  deviceName: string;
  key: string;
  value: unknown;
  valueType?: null | number;
  sourceQuality?: MonitorSample['source_quality']['validity'];
  sourceFacts?: MonitorSample['source_quality'];
  timeFacts?: MonitorSample['time_quality'];
  sourceMode?: 'normal' | 'test' | 'unknown';
  timeValidity?: 'good' | 'invalid' | 'questionable' | 'unknown';
  freshness?: MonitorSample['freshness'];
  updateKind?: MonitorSample['update_kind'];
  sourceTime?: null | string;
  sourceTimeStatus?: MonitorSample['source_time_status'];
  receivedTime?: null | string;
  protocolTime?: MonitorSample['protocol_time'];
  stateChangedAt?: string;
  dataTime?: MonitorSample['data_time'];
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
  pages: ReadonlyMap<number, ReadonlyMap<number, MonitorEntry>>;
  count: number;
  /** Selected entries backed by an actual acquisition, including bad or null values. */
  observedCount: number;
  retainedBytes: number;
  lastUpdate: null | string;
  transferId: string;
}
export interface MonitorEntry {
  scope: MonitorScope;
  sample: MonitorSample;
  bytes: number;
}
