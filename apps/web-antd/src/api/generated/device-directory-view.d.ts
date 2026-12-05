// Generated from the Rust management device-directory contract.

/**
 * Selected level and cursor for the following page.
 */
export interface DeviceDirectoryView {
  /**
   * Repeat the query with this exclusive cursor, or finish when null.
   */
  next_after_id: null | number;
  /**
   * Records in ascending primary-key order.
   */
  records: DeviceDirectoryEntry[];
}
/**
 * Narrow persisted selector entry.
 */
export interface DeviceDirectoryEntry {
  /**
   * Identifier within the selected level.
   */
  id: number;
  /**
   * Stored channel or device name.
   */
  name: string;
}
