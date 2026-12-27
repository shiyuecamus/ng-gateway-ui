// Generated from the Rust management commissioning-select contract.

export type DataTypeCode =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14;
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
 * Select individual rows or a snapshot-wide predicate with explicit exclusions.
 */
export interface CommissioningSelectRequest {
  /**
   * Required for explicit selection. Cannot be supplied when clearing or resolving.
   */
  choice?: EditChoice | null;
  /**
   * Excluded ordinals within the filter.
   */
  except?: number[];
  /**
   * Original draft revision.
   */
  expected_draft_rev: string;
  /**
   * Snapshot-wide selection.
   */
  filter?: EntryFilter | null;
  /**
   * Only an explicit clear operation unselects rows.
   */
  intent: 'add' | 'associate' | 'clear' | 'remove' | 'resolve';
  /**
   * Explicit positive source row numbers.
   */
  ordinals?: null | number[];
  /**
   * Required for resolution only.
   */
  resolution?: ConflictChoice | null;
  /**
   * Host-issued identity of one sealed source.
   */
  source_id: string;
}
/**
 * Deliberate per-item settings. Null explicitly clears an optional conversion.
 */
export interface EditChoice {
  /**
   * Explicit read/write choice.
   */
  access_mode?: null | number;
  /**
   * Applications with a specific requested execution grant.
   */
  applications?: number[];
  /**
   * Override when the original type is unknown.
   */
  data_type?: DataTypeCode | null;
  /**
   * Draft-local logical device reference.
   */
  device_ref: string;
  /**
   * Existing point identity for explicit association or removal.
   */
  existing_id?: null | number;
  /**
   * Explicit same-device feedback conditions. Empty means no state feedback is promised.
   */
  feedback?: JsonValue[];
  /**
   * Key for a new point or action only.
   */
  key?: null | string;
  /**
   * Reviewed name override.
   */
  name?: null | string;
  /**
   * Change negation only if present.
   */
  negate?: boolean | null;
  /**
   * Change, retain or clear affine offset.
   */
  offset?: null | number;
  /**
   * Change, retain or clear affine multiplier.
   */
  scale?: null | number;
  /**
   * Change, retain or clear unit.
   */
  unit?: null | string;
  /**
   * Exact additional native write binding.
   */
  write_binding?: JsonValue | null;
}
/**
 * Literal filter applied to the same sealed source for browsing and bulk editing.
 */
export interface EntryFilter {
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
  /**
   * Current session's inventory review for this exact source and draft revision.
   */
  inventory_id?: null | string;
  /**
   * Native traversal parent.
   */
  parent?: null | string;
  /**
   * Optional directory role.
   */
  purpose?: null | string;
  /**
   * Search for literal name or address text.
   */
  search?: null | string;
  /**
   * Include only rows already selected.
   */
  selected_only?: boolean;
}
/**
 * A complete partition of the overlapping site fields for exactly one candidate.
 */
export interface ConflictChoice {
  /**
   * Fields retained as currently installed.
   */
  installed: string[];
  /**
   * Exact physical point shown in the review.
   */
  point_id: number;
  /**
   * Host-issued review showing both values.
   */
  preview_id: string;
  /**
   * Fields requiring explicit replacement by the proposed values.
   */
  proposed: string[];
  /**
   * Start of the displayed conflict fragment.
   */
  start: number;
}
