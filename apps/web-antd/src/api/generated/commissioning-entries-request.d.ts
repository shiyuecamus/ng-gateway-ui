// Generated from the Rust management commissioning-entries contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * A single immutable keyset page of a sealed source.
 */
export interface CommissioningEntriesRequest {
  count?: null | number;
  cursor?: null | string;
  /**
   * Optional partition of the frozen inventory.
   */
  disposition?:
    | null
    | (
        | 'changed'
        | 'conflict'
        | 'new'
        | 'outside'
        | 'same'
        | 'site'
        | 'unavailable'
      );
  draft_rev: DecimalU64;
  /**
   * Current session's inventory review for this exact source and draft revision.
   */
  inventory_id?: null | string;
  /**
   * Return exactly this position for review-to-source navigation. No filters or cursor allowed.
   */
  ordinal?: null | number;
  parent?: null | string;
  purpose?: null | string;
  search?: null | string;
  selected_only?: boolean;
  source_id: string;
}
