// Generated from the Rust management commissioning-comparison contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * Retrieve a single authenticated category in a particular preview.
 */
export interface CommissioningComparisonRequest {
  category:
    | 'added'
    | 'changed'
    | 'conflict'
    | 'outside'
    | 'removed'
    | 'retained'
    | 'scope'
    | 'unseen';
  cursor?: null | string;
  draft_rev: DecimalU64;
  preview_id: string;
}
