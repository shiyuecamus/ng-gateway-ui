// Generated from the Rust management commissioning-entries contract.

export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };
export type DataTypeCode =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14;
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * A locally materialized window with a query-bound continuation.
 */
export interface CommissioningEntriesView {
  /**
   * Opaque token for the next page.
   */
  cursor: null | string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  draft_rev: string;
  /**
   * Exact ordered rows.
   */
  entries: EntryView[];
  /**
   * Sealed source.
   */
  source_id: string;
}
/**
 * One native entry and its separate user overrides.
 */
export interface EntryView {
  /**
   * Non-authorizing, device-specific classification.
   */
  assessment: Assessment | null;
  /**
   * Non-secret native engineering configuration.
   */
  configuration:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Declared logical type.
   */
  data_type: DataTypeCode | null;
  /**
   * Proposed business key.
   */
  key: null | string;
  /**
   * Source label.
   */
  label: string;
  /**
   * Source coordinate.
   */
  native_id: string;
  /**
   * Stable index within this acquisition.
   */
  ordinal: number;
  /**
   * Directory parent.
   */
  parent: string;
  /**
   * Directory role.
   */
  purpose: 'action' | 'branch' | 'device' | 'point' | 'service';
  /**
   * Evidence of read capability.
   */
  readable: boolean;
  /**
   * Inspection data only, never a production sample.
   */
  sample: null | SampleView;
  /**
   * Explicit reviewed override fields.
   */
  selection: JsonValue | null;
  /**
   * Why a candidate cannot be selected.
   */
  unavailable: null | string;
  /**
   * Engineering unit.
   */
  unit: null | string;
  /**
   * Evidence of write capability without a user grant.
   */
  writable: boolean;
}
/**
 * Small, read-only annotation for a returned candidate.
 */
export interface Assessment {
  /**
   * Inventory partition at the revision reviewed by the operator.
   */
  category:
    | 'changed'
    | 'conflict'
    | 'new'
    | 'outside'
    | 'same'
    | 'site'
    | 'unavailable';
  /**
   * Matched target only if unique.
   */
  existing_id: null | number;
  /**
   * Closed explanation from the host.
   */
  reason: string;
}
/**
 * The last observation at this address. Missing report fields are never filled from cache.
 */
export interface SampleView {
  /**
   * How the driver obtained this particular observation.
   */
  acquisition:
    | {
        cause: number;
        kind: 'iec104';
        negative: boolean;
        originator: number;
      }
    | {
        discard_oldest: boolean;
        kind: 'opcua_subscription';
        requested_publishing_ms: number;
        requested_queue_size: number;
        requested_sampling_ms: number;
        revised_publishing_ms: number;
        revised_queue_size: number;
        revised_sampling_ms: number;
      }
    | {
        kind: 'goose';
      }
    | {
        kind: 'mms_read';
      }
    | {
        kind: 'mms_report';
      }
    | {
        kind: 'opcua_read';
      };
  origin: null | OriginView;
  quality: null | SourceQualityView;
  received_ms: DecimalU64;
  source_time: null | string;
  value: JsonValue;
  value_present: boolean;
}
export interface OriginView {
  config_epoch: DecimalU64 | null;
  session_epoch: DecimalU64 | null;
  source_epoch: DecimalU64 | null;
  source_id: null | string;
}
export interface SourceQualityView {
  raw: null | RawQualityView;
  test: boolean | null;
  validity: 'good' | 'invalid' | 'questionable' | 'unknown';
}
export interface RawQualityView {
  bit_len: number;
  bytes: number[];
  protocol: string;
}
