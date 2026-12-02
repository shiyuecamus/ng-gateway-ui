// Generated from the Rust management role page contract.

/**
 * A decoded role page query. Omitted page fields select the shared defaults.
 */
export interface RolePageRequest {
  /**
   * Role code filter.
   */
  code?: null | string;
  /**
   * Inclusive upper bound for creation time.
   */
  end_time?: null | string;
  /**
   * Role name filter.
   */
  name?: null | string;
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
   * Exact role status filter.
   */
  status?: null | number | string;
}
