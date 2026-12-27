// Generated from the Rust management commissioning-inspect contract.

/**
 * A recorded readback leaves the protocol receipt unchanged.
 */
export interface CommissioningInspectView {
  /**
   * Destination.
   */
  app_id: number;
  /**
   * Requested check.
   */
  check_id: string;
  /**
   * Exact ticket.
   */
  delivery_id: string;
  /**
   * Evidence stage.
   */
  finding:
    | 'ambiguous'
    | 'conflict'
    | 'forbidden'
    | 'matched'
    | 'not_found'
    | 'original_only'
    | 'superseded'
    | 'unavailable'
    | 'unconfigured';
  /**
   * Receipt timestamp in decimal milliseconds.
   */
  finished_ms: string;
  /**
   * Digest of the independent original.
   */
  observed_sha256: null | string;
  /**
   * Actual point.
   */
  point_id: number;
  /**
   * Deployed reader identity.
   */
  reader: null | string;
  /**
   * Digest of the retained ticket.
   */
  receipt_sha256: string;
  /**
   * Verification window.
   */
  run_id: string;
}
