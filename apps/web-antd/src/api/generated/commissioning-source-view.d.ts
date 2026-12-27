// Generated from the Rust management commissioning-source contract.

/**
 * Server-issued identity and latest confirmed draft head.
 */
export interface CommissioningSourceView {
  /**
   * Local draft identity.
   */
  draft_id: string;
  /**
   * Confirmed revision.
   */
  draft_rev: string;
}
