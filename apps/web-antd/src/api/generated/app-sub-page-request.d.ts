// Generated from the Rust management app-sub page contract.

/**
 * A decoded subscription page query. Omitted page fields select the shared defaults.
 */
export interface AppSubPageRequest {
  /**
   * Exact owning application filter.
   */
  app_id?: null | number;
  /**
   * One-based page number expressed in the query string.
   */
  page?: null | string;
  /**
   * Maximum number of rows expressed in the query string.
   */
  page_size?: null | string;
}
