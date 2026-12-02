// Generated from the Rust management device-update contract.

/**
 * Update device configuration. Status is changed by its own command.
 */
export type DeviceUpdateRequest =
  | [number, number, string, string, JsonValue | null]
  | [number, number, string, string]
  | {
      /**
       * Owning channel selected for this device.
       */
      channel_id: number;
      /**
       * Configured device name.
       */
      device_name: string;
      /**
       * Driver-defined device type.
       */
      device_type: string;
      /**
       * Omission preserves the configuration. Null clears it.
       */
      driver_config?: JsonValue | null;
      /**
       * Existing device identifier.
       */
      id: number;
    };
export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };
