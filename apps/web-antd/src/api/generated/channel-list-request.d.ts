// Generated from the Rust management channel-list contract.

/**
 * Sort direction carried by a management query.
 */
export type SortDirection = 'asc' | 'desc';

/**
 * Sorting for the full channel selection.
 */
export interface ChannelListRequest {
  /**
   * Field used to order channel rows.
   */
  sort_by?: null | string;
  /**
   * Ordering direction.
   */
  sort_order?: null | SortDirection;
}
