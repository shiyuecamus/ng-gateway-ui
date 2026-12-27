// Generated from the Rust management commissioning-inventory contract.

/**
 * Explicit request to compare one directory against one draft device.
 */
export interface CommissioningInventoryRequest {
  /**
   * One selected existing or proposed device.
   */
  device_ref: string;
  /**
   * Optimistic lock before and after all read windows.
   */
  expected_draft_rev: string;
  /**
   * Host-issued immutable source.
   */
  source_id: string;
}
