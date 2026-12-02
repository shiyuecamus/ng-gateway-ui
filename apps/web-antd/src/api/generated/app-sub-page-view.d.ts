// Generated from the Rust management app-sub page contract.

/**
 * The `data` payload of a successful northward subscription page response.
 */
export interface AppSubPageView {
  /**
   * One-based selected page.
   */
  page: number;
  /**
   * Selected page size.
   */
  page_size: number;
  /**
   * Total pages at the selected size.
   */
  pages: number;
  /**
   * Complete rows in the selected window.
   */
  records: AppSubPageRecord[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One complete northward subscription in the management list.
 */
export interface AppSubPageRecord {
  /**
   * Subscribe to every eligible device.
   */
  all_devices: boolean;
  /**
   * Owning application identifier.
   */
  app_id: number;
  /**
   * Optional original ordered device identifiers.
   */
  device_ids: null | number[];
  /**
   * Subscription identifier.
   */
  id: number;
  /**
   * Original signed priority.
   */
  priority: number;
}
