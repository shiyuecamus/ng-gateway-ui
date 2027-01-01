// Generated from the Rust management app page contract.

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
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * Northward application page data and checked numbered-window metadata.
 */
export interface AppPageView {
  /**
   * One-based selected page.
   */
  page: number;
  /**
   * Maximum records in the selected window.
   */
  page_size: number;
  /**
   * Matching page count at the selected size.
   */
  pages: number;
  /**
   * Complete records in the selected window.
   */
  records: AppPageRecord[];
  /**
   * Matching record count as unsigned decimal text.
   */
  total: string;
}
/**
 * Complete persisted application and its observed connection in list, page and detail responses.
 */
export interface AppPageRecord {
  /**
   * Optional failure summary for the desired revision.
   */
  activation_error: null | string;
  /**
   * Last successfully applied revision, when present.
   */
  applied_revision: null | string;
  /**
   * Original plugin-defined JSON configuration.
   */
  config:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Application state for the desired revision.
   */
  configuration_state:
    | 'activating'
    | 'active'
    | 'blocked'
    | 'confirming'
    | 'disabled'
    | 'failed'
    | 'pending';
  /**
   * UTC time of the last configuration state update.
   */
  configuration_updated_at: string;
  /**
   * Observed runtime connection state when available.
   */
  connection_state: ConnectionStateView | null;
  /**
   * UTC time when the application was created.
   */
  created_at: string;
  /**
   * Optional application description.
   */
  description: null | string;
  /**
   * Desired revision as lossless decimal text.
   */
  desired_revision: string;
  /**
   * Application identifier.
   */
  id: number;
  /**
   * Application display name.
   */
  name: string;
  /**
   * Configured plugin identifier.
   */
  plugin_id: number;
  /**
   * Exact installed plugin type identifier.
   */
  plugin_type: string;
  queue_policy: AppQueuePolicyView;
  retry_policy: RetryPolicyView;
  /**
   * Original numeric status.
   */
  status: number;
  /**
   * UTC time when the application was last updated.
   */
  updated_at: string;
}
/**
 * One observed connection snapshot in a numbered management page.
 */
export interface ConnectionStateView {
  /**
   * Total attempts in the observed supervision loop.
   */
  attempt: string;
  /**
   * Current retry delay when available.
   */
  backoff: BackoffView | null;
  budget: RetryBudgetView;
  /**
   * Unix milliseconds when the snapshot was emitted.
   */
  emitted_at_unix_ms: string;
  /**
   * Last structured failure when available.
   */
  last_failure: ConnectionFailureView | null;
  /**
   * Phase reported by the connection owner.
   */
  phase:
    | 'Connected'
    | 'Connecting'
    | 'Disconnected'
    | 'Failed'
    | 'Initializing'
    | 'Reconnecting';
  /**
   * Unix milliseconds when the observed phase began.
   */
  phase_entered_at_unix_ms: string;
}
/**
 * Nonnegative duration with lossless seconds and a fractional nanosecond component.
 */
export interface BackoffView {
  /**
   * Fractional nanoseconds in addition to whole seconds.
   */
  nanos: number;
  /**
   * Whole seconds encoded as decimal text.
   */
  secs: string;
}
/**
 * Retry decision state for the observed snapshot.
 */
export interface RetryBudgetView {
  /**
   * Whether the supervisor has exhausted its budget.
   */
  exhausted: boolean;
  /**
   * Estimated remaining attempt count when known.
   */
  remaining_hint: null | number;
}
/**
 * Operator-facing diagnostic from the actual connection owner.
 */
export interface ConnectionFailureView {
  /**
   * Optional diagnostic identifier.
   */
  code: null | string;
  /**
   * Stable supervisor classification.
   */
  kind: 'Fatal' | 'Retryable' | 'ShutdownIncomplete' | 'Stop';
  /**
   * Phase reported by the connection owner.
   */
  phase: 'Connect' | 'Init' | 'Run';
  /**
   * Original admitted diagnostic text.
   */
  summary: string;
}
/**
 * Decoded persisted queue policy.
 */
export interface AppQueuePolicyView {
  /**
   * Maximum queue block duration in milliseconds.
   */
  block_duration: string;
  /**
   * Maximum disconnected buffer items.
   */
  buffer_capacity: number;
  /**
   * Whether queues may buffer while disconnected.
   */
  buffer_enabled: boolean;
  /**
   * Disconnected buffer expiration time in milliseconds.
   */
  buffer_expire_ms: string;
  /**
   * Ordinary queue item capacity.
   */
  capacity: number;
  /**
   * Maximum ordinary deliveries awaiting confirmation.
   */
  delivery_max_in_flight: number;
  /**
   * Encoded byte limit for one ordinary delivery.
   */
  delivery_max_payload_bytes: string;
  /**
   * Delay before retrying a delivery in milliseconds.
   */
  delivery_retry_ms: string;
  /**
   * Ordinary admission and completion timeout in milliseconds.
   */
  delivery_timeout_ms: string;
  /**
   * Original numeric discard or block behavior.
   */
  drop_policy: number;
  /**
   * Maximum retained point identities.
   */
  latest_capacity: number;
  /**
   * Byte limit for retained latest point state.
   */
  latest_max_bytes: string;
  /**
   * Maximum retained RPC and write replies.
   */
  reply_capacity: number;
  /**
   * Independent byte limit for replies and their encoding.
   */
  reply_max_bytes: string;
  /**
   * Maximum concurrent reply deliveries.
   */
  reply_max_in_flight: number;
}
/**
 * Decoded persisted retry policy.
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
