// Generated from the Rust management app-sub-update contract.

/**
 * Update the selection or priority of an existing northward subscription.
 */
export interface AppSubUpdateRequest {
  /**
   * An omitted field keeps the current setting.
   */
  all_devices?: boolean;
  /**
   * An omitted field keeps the stored IDs. Null clears them.
   */
  device_ids?: null | number[];
  /**
   * The subscription to update.
   */
  id: number;
  /**
   * An omitted field keeps the current signed priority.
   */
  priority?: number;
}
