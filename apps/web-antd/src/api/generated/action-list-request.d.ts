// Generated from the Rust management action-list contract.

/**
 * Sort direction carried by a management query.
 */
export type SortDirection = 'asc' | 'desc';

/**
 * Sorting for actions selected beneath the device identified by the route.
 */
export interface ActionListRequest {
  /**
   * Field used to order the action records.
   */
  sort_by?: null | string;
  /**
   * Direction of the requested ordering.
   */
  sort_order?: null | SortDirection;
}
