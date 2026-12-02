// Generated from the Rust management device page contract.

/**
 * Sort direction carried by a management query.
 */
export type SortDirection = 'asc' | 'desc';

/**
 * A decoded device page query. Omitted page fields select the shared defaults.
 */
export interface DevicePageRequest {
  /**
   * Exact owning channel filter.
   */
  channel_id?: null | number | string;
  /**
   * Device name substring filter.
   */
  device_name?: null | string;
  /**
   * Device type substring filter.
   */
  device_type?: null | string;
  /**
   * One-based page number expressed in the query string.
   */
  page?: null | string;
  /**
   * Maximum number of rows expressed in the query string.
   */
  page_size?: null | string;
  /**
   * Requested sort field, interpreted against the device page whitelist.
   */
  sort_by?: null | string;
  /**
   * Direction when the requested sort field is recognized.
   */
  sort_order?: null | SortDirection;
  /**
   * Exact status filter.
   */
  status?: null | number | string;
}
