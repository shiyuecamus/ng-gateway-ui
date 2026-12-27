// Generated from the Rust management commissioning-draft contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };

/**
 * A consistent local snapshot. This operation cannot open a device connection.
 */
export interface CommissioningDraftView {
  /**
   * Desired revision at creation.
   */
  base_revision: DecimalU64 | null;
  /**
   * Previously committed submission.
   */
  change_id: null | string;
  /**
   * New channel settings, if supplied.
   */
  channel: DraftChannelView | null;
  /**
   * Referenced installation channel.
   */
  channel_id: null | number;
  /**
   * Referenced installation device.
   */
  device_id: null | number;
  /**
   * Local device bindings.
   */
  devices: DraftDevice[];
  /**
   * Host-issued draft identity.
   */
  draft_id: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  draft_rev: string;
  /**
   * The sealed IEC mapping selected for the next common review.
   */
  engineering_source: null | string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  expires_ms: string;
  /**
   * Non-production route that the host can presently consider.
   */
  isolated_endpoint: null | string;
  /**
   * Eligible for a passive, local observation window.
   */
  observable: boolean;
  /**
   * Selected driver family.
   */
  protocol: 'iec104' | 'iec61850' | 'opcua';
  /**
   * Archived revision proposed as a new commit.
   */
  restored_from: DecimalU64 | null;
  /**
   * Selected items across pages.
   */
  selected: number;
  /**
   * Sealed source inventory, including coverage gaps.
   */
  sources: SourceView[];
  /**
   * Only the current login can inspect its active job.
   */
  task_id: null | string;
}
/**
 * Connection intent for a channel not yet published.
 */
export interface DraftChannelView {
  /**
   * Active or passive acquisition.
   */
  collection_type: number;
  connection_policy: ChannelConnectionPolicyView;
  /**
   * Driver-specific public settings.
   */
  driver_config:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Selected driver.
   */
  driver_id: number;
  /**
   * Channel name.
   */
  name: string;
  /**
   * Requested polling period.
   */
  period: null | number;
  /**
   * Change-only or always.
   */
  report_type: number;
  /**
   * Intended initial state.
   */
  status: number;
}
/**
 * Connection policy.
 */
export interface ChannelConnectionPolicyView {
  backoff: RetryPolicyView;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  connect_timeout_ms: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  read_timeout_ms: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  write_timeout_ms: string;
}
/**
 * Configured reconnect retry policy.
 */
export interface RetryPolicyView {
  /**
   * Initial retry interval in milliseconds.
   */
  initial_interval_ms: string;
  /**
   * Configured retry limit when one exists.
   */
  max_attempts: null | number;
  /**
   * Optional duration cap for the retry loop.
   */
  max_elapsed_time_ms: DecimalU64 | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  max_interval_ms: string;
  /**
   * Rate of interval growth after a retry.
   */
  multiplier: number;
  /**
   * Configured fractional retry jitter.
   */
  randomization_factor: number;
}
/**
 * A reviewed logical device, including its reference inside the draft.
 */
export interface DraftDevice {
  /**
   * Existing device identity when the target is already installed.
   */
  device_id: null | number;
  /**
   * Model or protocol device kind.
   */
  device_type: string;
  /**
   * Connection-independent device fields.
   */
  driver_config: JsonValue | null;
  /**
   * Reference used by selected rows in this draft.
   */
  local_ref: string;
  /**
   * Reviewed display name.
   */
  name: string;
}
/**
 * Host-assigned acquisition identity and coverage.
 */
export interface SourceView {
  /**
   * Available catalog original.
   */
  asset_digest: null | string;
  /**
   * Whether the requested scope was fully traversed.
   */
  complete: boolean;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  created_ms: string;
  /**
   * SHA-256 identity of the input.
   */
  digest: string;
  /**
   * Host-stamped service address when this came from a temporary connection.
   */
  endpoint: null | string;
  /**
   * Number in this acquisition only.
   */
  entries: number;
  /**
   * First admitted observation.
   */
  first: null | string;
  /**
   * Recorded coverage losses.
   */
  gaps: number;
  /**
   * Acquisition generation.
   */
  generation: null | string;
  /**
   * Native IEC 104 receipt for this one isolated request.
   */
  interrogation: InterrogationView | null;
  /**
   * Actual origin.
   */
  kind:
    | 'engineering'
    | 'isolated'
    | 'manual'
    | 'mms'
    | 'observation'
    | 'revision'
    | 'scl'
    | 'workbook';
  /**
   * Original display name.
   */
  label: string;
  /**
   * End of the observation interval.
   */
  last: null | string;
  /**
   * Reason for a partial result.
   */
  reason: null | string;
  /**
   * Number of unadopted rows released after publication.
   */
  retired: number;
  /**
   * Immutable source identity.
   */
  source_id: string;
}
/**
 * IEC 104 service receipt, distinct from completeness of the returned monitoring data.
 */
export interface InterrogationView {
  /**
   * COT, N(S), N(R) at acceptance.
   *
   * @minItems 3
   * @maxItems 3
   */
  acceptance: [number, number, number] | null;
  /**
   * Station address.
   */
  ca: number;
  /**
   * A matching positive ACTTERM was observed.
   */
  completed: boolean;
  /**
   * Read totals or general information.
   */
  counter: boolean;
  /**
   * QCC or QOI.
   */
  qualifier: number;
  /**
   * COT, N(S), N(R) on the final reply.
   *
   * @minItems 3
   * @maxItems 3
   */
  termination: [number, number, number];
}
