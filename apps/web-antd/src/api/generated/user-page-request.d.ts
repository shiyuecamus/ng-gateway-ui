// Generated from the Rust management user page contract.

/**
 * A decoded user page query. Omitted page fields select the shared defaults.
 */
export interface UserPageRequest {
  /**
   * User email filter.
   */
  email?: null | string;
  /**
   * Inclusive upper bound for creation time.
   */
  end_time?: null | string;
  /**
   * One-based page number expressed in the query string.
   */
  page?: null | string;
  /**
   * Maximum number of rows expressed in the query string.
   */
  page_size?: null | string;
  /**
   * Inclusive lower bound for creation time.
   */
  start_time?: null | string;
  /**
   * Exact user status filter.
   */
  status?: null | number | string;
  /**
   * User name filter.
   */
  username?: null | string;
}
