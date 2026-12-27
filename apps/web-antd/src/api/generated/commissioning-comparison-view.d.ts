// Generated from the Rust management commissioning-comparison contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };

/**
 * One bounded page in a complete reviewed set.
 */
export interface CommissioningComparisonView {
  category:
    | 'added'
    | 'changed'
    | 'conflict'
    | 'outside'
    | 'removed'
    | 'retained'
    | 'scope'
    | 'unseen';
  cursor: null | string;
  draft_rev: DecimalU64;
  items: ComparisonEntry[];
  preview_id: string;
  start: number;
  total: number;
}
/**
 * The three inputs and the resulting decision. Missing evidence is represented by null.
 */
export interface ComparisonEntry {
  adopted: JsonValue | null;
  base: JsonValue | null;
  choice: JsonValue | null;
  current: JsonValue | null;
  device_id: null | number;
  existing_id: null | number;
  key: string;
  kind: string;
  offered: JsonValue | null;
  /**
   * Explicit site conflicts. Native binding conflicts are never resolved field by field.
   */
  overlaps: string[];
  previous: null | SourceLocation;
  proposed: JsonValue | null;
  proposed_id: null | number;
  reason: string;
  source: null | SourceLocation;
}
/**
 * Immutable source location, independent of the review position.
 */
export interface SourceLocation {
  ordinal: number;
  source_id: string;
}
