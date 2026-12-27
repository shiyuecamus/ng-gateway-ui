// Generated from the Rust management commissioning-recheck contract.

/**
 * A new passive window never authorizes a device request.
 */
export interface CommissioningRecheckRequest {
  /**
   * Empty means all original destinations.
   */
  applications: number[];
  /**
   * Installed channel within this change.
   */
  channel_id: number;
  /**
   * Empty means every eligible point, otherwise sorted positive identifiers.
   */
  points: number[];
  /**
   * Exact applied revision.
   */
  revision: string;
}
