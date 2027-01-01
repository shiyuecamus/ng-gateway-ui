// Generated from the Rust management ws-monitor contract.

/**
 * The published monitor contract. No whole-device side channel exists.
 */
export type WsMonitorView =
  | {
      activation_generation: DecimalU64;
      code: MonitorFailure;
      device_id: number;
      request_id: string;
      subscription_id: string;
      type: 'device_error';
    }
  | {
      boundary: FragmentBoundary;
      changes: MonitorChange[];
      header: FragmentHeader;
      type: 'fragment';
    }
  | {
      devices: MonitorWindow[];
      request_id: string;
      subscription_id: string;
      type: 'subscribed';
    };
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * A coverage gap withdraws only this device until its next complete snapshot. Other failures require a new selection.
 */
export type MonitorFailure =
  | 'coverage_gap'
  | 'item_too_large'
  | 'transfer_expired'
  | 'transfer_limit';
/**
 * Equal-length tags make the exact final byte count independent of the next sample.
 */
export type FragmentBoundary = 'last' | 'more';
/**
 * Stable relative slot order permits continuation without revisiting a prefix.
 */
export type MonitorChange =
  | {
      op: 'remove';
      point_id: number;
      point_key: string;
      scope: MonitorScope;
      slot: number;
    }
  | {
      op: 'upsert';
      sample: MonitorSample;
      scope: MonitorScope;
      slot: number;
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
  update_kind: 'freshness' | 'observation' | 'sourceGap';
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
 * Stable wire namespaces.
 */
export type MonitorScope = 'client' | 'server' | 'shared' | 'telemetry';
/**
 * One frozen version is used for the entire transfer, including a full fallback.
 */
export type TransferKind =
  | {
      base_version: DecimalU64;
      kind: 'delta';
    }
  | {
      kind: 'snapshot';
    };

/**
 * The server resolves and authorizes each device before accepting the selection.
 */
export interface MonitorWindow {
  activation_generation: DecimalU64;
  channel_id: number;
  device_id: number;
  /**
   * Configured matches before taking the page.
   */
  matched: number;
  /**
   * Bound slots, including those still waiting for their first observation.
   */
  selected: number;
}
/**
 * Stable transfer context. Sequence and fragment number are independent.
 */
export interface FragmentHeader {
  activation_generation: DecimalU64;
  last_update: null | string;
  meta: MonitorDeviceView;
  /**
   * Number of accepted entries preceding this fragment.
   */
  offset: number;
  part: number;
  request_id: string;
  subscription_id: string;
  totals: MonitorCounts;
  transfer: TransferKind;
  transfer_id: string;
  version: DecimalU64;
}
/**
 * Device identity at the observed revision.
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
 * Every upsert and removal counts towards its own namespace.
 */
export interface MonitorCounts {
  client: number;
  server: number;
  shared: number;
  telemetry: number;
}
