// Generated from the Rust management commissioning-versions contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * Descending page over one channel's immutable versions.
 */
export interface CommissioningVersionsRequest {
  /**
   * Exclusive high cursor within that scope.
   */
  before?: DecimalU64 | null;
  /**
   * Current desired revision for the next page.
   */
  head?: DecimalU64 | null;
}
