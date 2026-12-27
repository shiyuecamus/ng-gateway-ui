// Generated from the Rust management commissioning-inspect contract.

/**
 * A stored destination is the only authority for readback.
 */
export interface CommissioningInspectRequest {
  /**
   * The receiving application.
   */
  app_id: number;
  /**
   * Idempotent inspection identity.
   */
  check_id: string;
  /**
   * Exact previously acknowledged ticket.
   */
  delivery_id: string;
  /**
   * The point as originally delivered.
   */
  point_id: number;
}
