// Generated from the Rust management action page contract.

/**
 * Sort direction carried by a management query.
 */
export type SortDirection = 'asc' | 'desc';

/**
 * A decoded action page query. Omitted page fields select the shared defaults.
 */
export interface ActionPageRequest {
  /**
   * Exact command filter.
   */
  command?: null | string;
  /**
   * Exact owning device filter.
   */
  device_id?: null | number | string;
  /**
   * Action name substring filter.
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
   * Requested sort field, interpreted against the action whitelist.
   */
  sort_by?: null | string;
  /**
   * Direction when the requested sort field is recognized.
   */
  sort_order?: null | SortDirection;
}
