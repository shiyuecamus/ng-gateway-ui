// Generated from the Rust management app-delete contract.

/**
 * Delete an application at the revision the operator inspected.
 */
export interface AppDeleteRequest {
  /**
   * Exact desired revision carried as decimal text by the query.
   */
  expected_revision: string;
}
