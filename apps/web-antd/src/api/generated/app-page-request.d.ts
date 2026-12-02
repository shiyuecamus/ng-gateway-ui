// Generated from the Rust management app page contract.

/**
 * Application filters accepted by the numbered route.
 */
export interface AppPageRequest {
  /**
   * Inclusive upper bound for application creation time.
   */
  end_time?: null | string;
  /**
   * Application name substring filter.
   */
  name?: null | string;
  /**
   * One-based page number expressed in the query string.
   */
  page?: null | string;
  /**
   * Maximum rows per page expressed in the query string.
   */
  page_size?: null | string;
  /**
   * Exact owning plugin identifier.
   */
  plugin_id?: null | number | string;
  /**
   * Inclusive lower bound for application creation time.
   */
  start_time?: null | string;
  /**
   * Exact persisted status filter.
   */
  status?: null | number | string;
}
