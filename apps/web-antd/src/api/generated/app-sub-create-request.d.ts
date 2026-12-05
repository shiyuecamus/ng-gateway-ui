// Generated from the Rust management app-sub-create contract.

/**
 * Select the devices and delivery priority for a new application subscription.
 */
export interface AppSubCreateRequest {
  /**
   * Subscribe to every eligible device.
   */
  all_devices: boolean;
  /**
   * Identifier of the installed northward application.
   */
  app_id: number;
  /**
   * Ordered list of explicitly selected device identifiers.
   */
  device_ids?: null | number[];
  /**
   * Signed delivery priority.
   */
  priority: number;
}
