// Generated from the Rust management commissioning-create contract.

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
 * Local creation with an idempotency key. Omit both IDs for a new gateway.
 */
export interface CommissioningCreateRequest {
  /**
   * Optional uninstalled channel, without secret material.
   */
  channel?: ChannelCreateRequest | null;
  /**
   * Original installed channel, when selected.
   */
  channel_id?: null | number;
  /**
   * Original installed device within this channel.
   */
  device_id?: null | number;
  /**
   * New or explicitly retained device bindings.
   */
  devices?: DraftDevice[];
  /**
   * Supported driver family.
   */
  protocol: 'iec104' | 'iec61850' | 'opcua';
  /**
   * Caller-generated creation key, scoped to the account.
   */
  request_id: string;
  /**
   * Read-only reversal of one installed version. Excludes device and connection edits.
   */
  restore?: null | RestoreRequest;
}
/**
 * Initial channel configuration. Enabling a channel also requires activation authority.
 */
export interface ChannelCreateRequest {
  /**
   * Numeric active collection or passive reporting mode.
   */
  collection_type: number;
  connection_policy: ChannelConnectionPolicyRequest;
  /**
   * Configuration interpreted by the selected driver.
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
   * Selected installed driver.
   */
  driver_id: number;
  /**
   * Channel name.
   */
  name: string;
  /**
   * Polling period in milliseconds.
   */
  period?: null | number;
  /**
   * Numeric report-on-change or report-always mode.
   */
  report_type: number;
  /**
   * Initial state. Zero enables collection and one disables it. Omission enables it.
   */
  status?: number;
}
/**
 * Connection timeouts and reconnect policy.
 */
export interface ChannelConnectionPolicyRequest {
  backoff?: ChannelRetryPolicyRequest;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  connect_timeout_ms?: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  read_timeout_ms?: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  write_timeout_ms?: string;
}
/**
 * Optional reconnect settings.
 */
export interface ChannelRetryPolicyRequest {
  /**
   * Initial elapsed time before the next try, as decimal milliseconds.
   */
  initial_interval_ms?: string;
  /**
   * Maximum retry count. Null allows retries without an attempt limit.
   */
  max_attempts?: null | number;
  /**
   * Optional retry time limit, as decimal milliseconds.
   */
  max_elapsed_time_ms?: DecimalU64 | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  max_interval_ms?: string;
  /**
   * Exponential backoff multiplier.
   */
  multiplier?: number;
  /**
   * Fractional randomization factor.
   */
  randomization_factor?: number;
}
/**
 * A reviewed logical device, including its reference inside the draft.
 */
export interface DraftDevice {
  /**
   * Existing device identity when the target is already installed.
   */
  device_id?: null | number;
  /**
   * Model or protocol device kind.
   */
  device_type: string;
  /**
   * Connection-independent device fields.
   */
  driver_config?: JsonValue | null;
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
 * Exact historical choice, with no client-supplied topology or grant payload.
 */
export interface RestoreRequest {
  /**
   * Original content fingerprint from version history.
   */
  content_sha256: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  expected_revision: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  from_revision: string;
}
