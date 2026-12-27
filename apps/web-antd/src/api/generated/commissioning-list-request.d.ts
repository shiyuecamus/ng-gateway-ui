// Generated from the Rust management commissioning-list contract.

/**
 * Both lists use owner-scoped read access. Only editable drafts may be paged.
 */
export type DraftListScope = 'editable' | 'recent';

export interface CommissioningListRequest {
  cursor?: null | string;
  scope: DraftListScope;
}
