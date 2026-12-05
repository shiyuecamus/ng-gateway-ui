// Generated from the Rust management device-list contract.

export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };
/**
 * Devices configured under a channel, in selection order.
 */
export type DeviceListView = DeviceDetailView[];

/**
 * One complete device in the management list.
 */
export interface DeviceDetailView {
  /**
   * Owning channel identifier.
   */
  channel_id: number;
  /**
   * Device name.
   */
  device_name: string;
  /**
   * Driver-defined device type identifier.
   */
  device_type: string;
  /**
   * Optional driver-specific configuration JSON.
   */
  driver_config:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Device identifier.
   */
  id: number;
  /**
   * Original numeric device status.
   */
  status: number;
}
