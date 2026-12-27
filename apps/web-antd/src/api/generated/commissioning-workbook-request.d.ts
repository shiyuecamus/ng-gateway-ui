// Generated from the Rust management commissioning-workbook contract.

/**
 * Exact metadata beside one multipart workbook. The file cannot supply an operator or target.
 */
export interface CommissioningWorkbookRequest {
  /**
   * A positive, unchanged draft revision.
   */
  expected_draft_rev: string;
  /**
   * Operator-provided document name or site reference.
   */
  label: string;
}
