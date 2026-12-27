// Generated from the Rust management commissioning-change contract.

/**
 * Confirm one reviewed snapshot without re-uploading a mutable topology.
 */
export interface CommissioningChangeRequest {
  /**
   * Idempotency key for this publication.
   */
  change_id: string;
  /**
   * Every displayed affected channel, in ascending order.
   */
  confirmed_reconnect_channels: number[];
  /**
   * Host-assigned draft identifier.
   */
  draft_id: string;
  /**
   * Original draft version.
   */
  draft_rev: string;
  /**
   * Full canonical digest from the review.
   */
  preview_digest: string;
  /**
   * Exact prior server preview.
   */
  preview_id: string;
}
