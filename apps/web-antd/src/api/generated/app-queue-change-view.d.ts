// Generated from the Rust management app-queue-change contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * Queue admission behavior at the ordinary mailbox limit.
 */
export type DropPolicy = 0 | 1;

/**
 * Receipt returned during change, direct readback, and idempotency recovery.
 */
export interface AppQueueChangeView {
  receipt: AppQueueReceiptView;
  /**
   * Current runtime owner witnessed at that exact revision and policy.
   */
  running: AppQueueOwnerView | null;
}
/**
 * Original app-scoped change.
 */
export interface AppQueueReceiptView {
  /**
   * Application that owns the desired policy.
   */
  app_id: number;
  /**
   * Exact app owner that acknowledged this edit if applied.
   */
  applied_owner_id: null | string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  created_at_ms: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  desired_revision: string;
  edit: AppQueueEditView;
  /**
   * Stable operation identity.
   */
  operation_id: string;
  /**
   * Last witnessed durable outcome.
   */
  phase:
    | 'APPLIED'
    | 'APPLY_FAILED'
    | 'AUTHORITY_CHANGED'
    | 'DESIRED_COMMITTED'
    | 'SAVED_DISABLED'
    | 'VERIFICATION_PENDING';
  /**
   * Current caller's idempotency identity.
   */
  request_id: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  updated_at_ms: string;
}
/**
 * Original reviewed intent.
 */
export interface AppQueueEditView {
  /**
   * Desired revision required at submission.
   */
  expected_revision: string;
  patch: AppQueuePatchView;
}
/**
 * Exact edited and untouched fields.
 */
export interface AppQueuePatchView {
  /**
   * Maximum wait for an ordinary send in milliseconds.
   */
  block_duration: DecimalU64 | null;
  /**
   * Ordinary disconnected event buffer slots.
   */
  buffer_capacity: DecimalU64 | null;
  /**
   * Whether the disconnected ordinary buffer is enabled.
   */
  buffer_enabled: boolean | null;
  /**
   * Lifetime of an ordinary disconnected event.
   */
  buffer_expire_ms: DecimalU64 | null;
  /**
   * Ordinary physical mailbox slots.
   */
  capacity: DecimalU64 | null;
  /**
   * Maximum concurrent ordinary deliveries.
   */
  delivery_max_in_flight: DecimalU64 | null;
  /**
   * Maximum encoded bytes in one delivery.
   */
  delivery_max_payload_bytes: DecimalU64 | null;
  /**
   * Wait before trying latest-state delivery again.
   */
  delivery_retry_ms: DecimalU64 | null;
  /**
   * Overall lifetime for one delivery.
   */
  delivery_timeout_ms: DecimalU64 | null;
  /**
   * Strategy when the ordinary mailbox fills.
   */
  drop_policy: DropPolicy | null;
  /**
   * Maximum latest-state point identities.
   */
  latest_capacity: DecimalU64 | null;
  /**
   * Combined retained and in-flight ordinary bytes.
   */
  latest_max_bytes: DecimalU64 | null;
  /**
   * Maximum retained reply reservations.
   */
  reply_capacity: DecimalU64 | null;
  /**
   * Combined retained and in-flight reply bytes.
   */
  reply_max_bytes: DecimalU64 | null;
  /**
   * Maximum concurrent independent replies.
   */
  reply_max_in_flight: DecimalU64 | null;
}
/**
 * Fresh observation of the exact policy represented by a receipt.
 */
export interface AppQueueOwnerView {
  /**
   * Runtime owner holding the exact durable policy.
   */
  owner_id: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  policy_revision: string;
}
