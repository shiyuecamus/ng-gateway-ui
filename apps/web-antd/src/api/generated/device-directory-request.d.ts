// Generated from the Rust management device-directory contract.

/**
 * Select channels or the devices under one channel in ascending primary-key order.
 */
export interface DeviceDirectoryRequest {
  /**
   * Exclude this ID and every smaller ID.
   */
  after_id?: null | number;
  /**
   * Omit to browse channels.
   */
  channel_id?: null | number;
  /**
   * Maximum returned entries. Defaults to 50.
   */
  page_size?: null | number;
}
