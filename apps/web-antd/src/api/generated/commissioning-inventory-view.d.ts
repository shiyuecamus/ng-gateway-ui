// Generated from the Rust management commissioning-inventory contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * Temporary result that can only narrow a page or a bulk selection.
 */
export interface CommissioningInventoryView {
  /**
   * Complete disjoint counts.
   */
  counts: {
    changed?: number;
    conflict?: number;
    new?: number;
    outside?: number;
    same?: number;
    site?: number;
    unavailable?: number;
  };
  draft_rev: DecimalU64;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  expires_ms: string;
  /**
   * Installed generation, absent for a new channel.
   */
  installed_revision: DecimalU64 | null;
  /**
   * Authenticated scope for subsequent page queries.
   */
  inventory_id: string;
  /**
   * Frozen source and revision.
   */
  source_id: string;
  /**
   * Existing device members outside the supplied coverage.
   */
  unseen: number;
}
