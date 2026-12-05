// Generated from the Rust management device-list contract.

/**
 * Sort direction carried by a management query.
 */
export type SortDirection = 'asc' | 'desc';

/**
 * Sorting for the devices beneath the channel identified by the route.
 */
export interface DeviceListRequest {
  /**
   * Field used to order the device records.
   */
  sort_by?: null | string;
  /**
   * Direction of the requested ordering.
   */
  sort_order?: null | SortDirection;
}
