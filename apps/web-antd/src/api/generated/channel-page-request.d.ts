// Generated from the Rust management channel page contract.

/**
 * Sort direction carried by a management query.
 */
export type SortDirection = 'asc' | 'desc';

/**
 * Channel filters and sort keys accepted by the numbered route.
 */
export interface ChannelPageRequest {
  /**
   * Channel name substring filter.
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
   * Requested sort key, interpreted against the channel whitelist.
   */
  sort_by?: null | string;
  /**
   * Direction when the requested sort key is recognized.
   */
  sort_order?: null | SortDirection;
  /**
   * Exact persisted status filter.
   */
  status?: null | number | string;
}
