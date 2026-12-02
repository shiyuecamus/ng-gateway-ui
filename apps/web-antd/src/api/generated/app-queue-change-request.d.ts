// Generated from the Rust management app-queue-change contract.

/**
 * Submit a reviewed app queue edit under the caller's idempotency key.
 */
export interface AppQueueChangeRequest {
  edit: AppQueueEditRequest;
  /**
   * Retain this identity when recovering the result of the same edit.
   */
  request_id: string;
}
/**
 * Reviewed edit at its original desired revision.
 */
export interface AppQueueEditRequest {
  /**
   * Compare-and-swap token from the original app configuration.
   */
  expected_revision: string;
  patch: AppQueuePatchRequest;
}
/**
 * Exact settings supplied by the operator.
 */
export interface AppQueuePatchRequest {
  /**
   * Maximum wait for an ordinary send in milliseconds.
   */
  block_duration?: string;
  /**
   * Ordinary disconnected event buffer slots.
   */
  buffer_capacity?: string;
  /**
   * Whether the disconnected ordinary buffer is enabled.
   */
  buffer_enabled?: boolean;
  /**
   * Lifetime of an ordinary disconnected event.
   */
  buffer_expire_ms?: string;
  /**
   * Ordinary physical mailbox slots.
   */
  capacity?: string;
  /**
   * Maximum concurrent ordinary deliveries.
   */
  delivery_max_in_flight?: string;
  /**
   * Maximum encoded bytes in one delivery.
   */
  delivery_max_payload_bytes?: string;
  /**
   * Wait before trying latest-state delivery again.
   */
  delivery_retry_ms?: string;
  /**
   * Overall lifetime for one delivery.
   */
  delivery_timeout_ms?: string;
  /**
   * Strategy when the ordinary mailbox fills.
   */
  drop_policy?: 0 | 1;
  /**
   * Maximum latest-state point identities.
   */
  latest_capacity?: string;
  /**
   * Combined retained and in-flight ordinary bytes.
   */
  latest_max_bytes?: string;
  /**
   * Maximum retained reply reservations.
   */
  reply_capacity?: string;
  /**
   * Combined retained and in-flight reply bytes.
   */
  reply_max_bytes?: string;
  /**
   * Maximum concurrent independent replies.
   */
  reply_max_in_flight?: string;
}
