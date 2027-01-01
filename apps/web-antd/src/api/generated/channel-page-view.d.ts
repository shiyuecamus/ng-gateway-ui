// Generated from the Rust management channel page contract.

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
 * Channel page data and checked numbered-window metadata.
 */
export interface ChannelPageView {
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
  records: ChannelDetailView[];
  /**
   * Matching record count as unsigned decimal text.
   */
  total: string;
}
/**
 * Complete channel observation and activation permissions for one row.
 */
export interface ChannelDetailView {
  /**
   * Activation permission projected by the authenticated host.
   */
  can_activate: boolean;
  /**
   * Original numeric collection mode.
   */
  collection_type: 0 | 1;
  /**
   * Desired and applied configuration state when available.
   */
  configuration: ChannelConfigurationView | null;
  connection_policy: ChannelConnectionPolicyView;
  /**
   * Observed runtime connection state when available.
   */
  connection_state: ConnectionStateView | null;
  /**
   * Original driver-defined JSON configuration.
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
   * Configured driver identifier.
   */
  driver_id: number;
  /**
   * Configured driver type with its version suffix.
   */
  driver_type: string;
  /**
   * Publication associated with the desired revision.
   */
  engineering_publication: ChannelPublicationView | null;
  /**
   * Channel identifier.
   */
  id: number;
  /**
   * Display name.
   */
  name: string;
  /**
   * Collection period in milliseconds when configured.
   */
  period: null | number;
  /**
   * Original numeric reporting mode.
   */
  report_type: 0 | 1;
  /**
   * Installed runtime driver type when available.
   */
  runtime_driver_type: null | string;
  /**
   * Original numeric status.
   */
  status: 0 | 1;
}
/**
 * Channel configuration apply state and lossless revision identifiers.
 */
export interface ChannelConfigurationView {
  /**
   * Most recently applied revision, when present.
   */
  applied_revision: null | string;
  /**
   * Owning channel identifier.
   */
  channel_id: number;
  /**
   * Desired revision as lossless decimal text.
   */
  desired_revision: string;
  /**
   * Failure summary for the desired revision, when present.
   */
  last_error: null | string;
  /**
   * Application state for the desired revision.
   */
  state:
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
  updated_at: string;
}
/**
 * Decoded persisted connection policy.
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
 * One observed connection snapshot in a numbered management page.
 */
export interface ConnectionStateView {
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  attempt: string;
  /**
   * Current retry delay when available.
   */
  backoff: BackoffView | null;
  budget: RetryBudgetView;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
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
   * A lossless unsigned 64-bit integer on the management wire.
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
 * Engineering publication belonging to the displayed desired revision.
 */
export interface ChannelPublicationView {
  /**
   * Revision the publication replaced, when present.
   */
  base_revision: null | string;
  /**
   * Owning channel identifier.
   */
  channel_id: number;
  /**
   * UTC time when publication committed.
   */
  created_at: string;
  /**
   * Desired revision as lossless decimal text.
   */
  desired_revision: string;
  /**
   * Identity of the reviewed preview bytes.
   */
  preview_digest: string;
  /**
   * Actor that committed the publication.
   */
  published_by: string;
  /**
   * Identity of the original source bytes.
   */
  source_digest: string;
}
