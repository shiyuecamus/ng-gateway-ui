// Generated from the Rust management point page contract.

/**
 * Sort direction carried by a management query.
 */
export type SortDirection = 'asc' | 'desc';

/**
 * A decoded point page query. Omitted page fields select the shared defaults.
 */
export interface PointPageRequest {
  /**
   * Exact access mode filter.
   */
  access_mode?: null | number | string;
  /**
   * Exact wire data type filter.
   */
  data_type?: null | number | string;
  /**
   * Exact owning device filter.
   */
  device_id?: null | number | string;
  /**
   * Exact point key filter.
   */
  key?: null | string;
  /**
   * Point name substring filter.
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
   * Requested sort field, interpreted against the point whitelist.
   */
  sort_by?: null | string;
  /**
   * Direction when the requested sort field is recognized.
   */
  sort_order?: null | SortDirection;
  /**
   * Exact point kind filter.
   */
  type?: null | number | string;
}
