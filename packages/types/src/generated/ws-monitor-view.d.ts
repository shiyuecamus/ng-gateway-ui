// Generated from the Rust management ws-monitor contract.

/**
 * Typed monitor messages while their original point backing remains live.
 */
export type WsMonitorView =
  | {
      /**
       * Device identities authorized for this connection.
       */
      device_ids: number[];
      /**
       * Request identity of the accepted selection.
       */
      request_id: string;
      type: 'subscribed';
    }
  | {
      /**
       * Monotonic channel activation generation matching the client's accepted baseline.
       */
      activation_generation: string;
      attributes_upserts: MonitorAttributes1;
      /**
       * Last client-acknowledged version from which this delta applies cleanly.
       */
      base_version: string;
      /**
       * Last gateway update timestamp for this delta.
       */
      last_update: null | string;
      meta: MonitorDeviceView1;
      removed_attributes: MonitorRemovedAttributes;
      /**
       * Telemetry keys removed within the same activation generation.
       */
      removed_telemetry: string[];
      /**
       * Selection identity owning this delta.
       */
      request_id: string;
      /**
       * Telemetry points created or updated strictly after `base_version`.
       */
      telemetry_upserts: {
        [k: string]: MonitorSample | undefined;
      };
      type: 'delta';
      /**
       * Resulting device state version after applying this delta atomically.
       */
      version: string;
    }
  | {
      /**
       * Monotonic channel activation generation owning this topology.
       */
      activation_generation: string;
      attributes: MonitorAttributes;
      /**
       * Last gateway update, absent for an empty baseline.
       */
      last_update: null | string;
      meta: MonitorDeviceView;
      /**
       * Selection identity owning this snapshot.
       */
      request_id: string;
      /**
       * Current telemetry keyed by its stable point key.
       */
      telemetry: {
        [k: string]: MonitorSample | undefined;
      };
      type: 'snapshot';
      /**
       * Monotonic device state version represented by this snapshot.
       */
      version: string;
    };
export type MonitorSample = {
  data_time: null | {
    fallback:
      | null
      | (
          | {
              kind: 'clockFailure' | 'invalid' | 'unsynchronized';
            }
          | {
              kind: 'unavailable';
              status:
                | 'invalid'
                | 'notBound'
                | 'notObserved'
                | 'notProvided'
                | 'partial'
                | 'provided'
                | 'uninterpreted';
            }
        );
    origin: 'gatewayReceived' | 'gatewayStateChanged' | 'source';
    time: string;
  };
  freshness: 'current' | 'recovering' | 'stale' | 'unknown';
  origin: {
    config_epoch: null | string;
    session_epoch: null | string;
    source_epoch: null | string;
    source_id: null | string;
  };
  point_id: number;
  point_key: string;
  protocol_time: null | {
    kind: 'datasetStateChanged' | 'reportCreated' | 'upstreamServer';
    time: string;
  };
  received_time: null | string;
  source_quality: {
    raw: null | {
      bit_len: number;
      bytes: number[];
      protocol: string;
    };
    test: boolean | null;
    validity: 'good' | 'invalid' | 'questionable' | 'unknown';
  };
  source_time: null | string;
  source_time_status:
    | 'invalid'
    | 'notBound'
    | 'notObserved'
    | 'notProvided'
    | 'partial'
    | 'provided'
    | 'uninterpreted';
  state_changed_at: string;
  time_quality: null | {
    accuracy: null | number;
    clock_failure: boolean | null;
    clock_not_synchronized: boolean | null;
    leap_seconds_known: boolean | null;
    raw: null | {
      bit_len: number;
      bytes: number[];
      protocol: string;
    };
    substituted: boolean | null;
    summer_time: boolean | null;
    validity: 'good' | 'invalid' | 'questionable' | 'unknown';
  };
  update_kind: 'freshness' | 'observation';
  value:
    | null
    | (
        | boolean
        | number
        | string
        | {
            ieee754_bits: string;
          }
      );
  value_type:
    | (0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14)
    | null;
};

/**
 * Current attribute maps for all three scopes.
 */
export interface MonitorAttributes {
  /**
   * Device-owned client attributes.
   */
  client: {
    [k: string]: MonitorSample | undefined;
  };
  /**
   * Server-owned attributes.
   */
  server: {
    [k: string]: MonitorSample | undefined;
  };
  /**
   * Shared attributes.
   */
  shared: {
    [k: string]: MonitorSample | undefined;
  };
}
/**
 * Current device metadata.
 */
export interface MonitorDeviceView {
  /**
   * Channel that owns the device.
   */
  channel_id: number;
  /**
   * Name borrowed from the current snapshot.
   */
  device_name: string;
  /**
   * Stable device identity.
   */
  id: number;
}
/**
 * Attribute points created or updated strictly after `base_version`.
 */
export interface MonitorAttributes1 {
  /**
   * Device-owned client attributes.
   */
  client: {
    [k: string]: MonitorSample | undefined;
  };
  /**
   * Server-owned attributes.
   */
  server: {
    [k: string]: MonitorSample | undefined;
  };
  /**
   * Shared attributes.
   */
  shared: {
    [k: string]: MonitorSample | undefined;
  };
}
/**
 * Current device metadata.
 */
export interface MonitorDeviceView1 {
  /**
   * Channel that owns the device.
   */
  channel_id: number;
  /**
   * Name borrowed from the current snapshot.
   */
  device_name: string;
  /**
   * Stable device identity.
   */
  id: number;
}
/**
 * Attribute keys removed within the same activation generation.
 */
export interface MonitorRemovedAttributes {
  /**
   * Removed client attribute point keys.
   */
  client: string[];
  /**
   * Removed server attribute point keys.
   */
  server: string[];
  /**
   * Removed shared attribute point keys.
   */
  shared: string[];
}
