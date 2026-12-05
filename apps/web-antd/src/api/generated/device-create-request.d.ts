// Generated from the Rust management device-create contract.

/**
 * Strict device creation input.
 */
export type DeviceCreateRequest =
  | [number, string, string, JsonValue | null]
  | {
      /**
       * Owning channel.
       */
      channel_id: number;
      /**
       * Device name.
       */
      device_name: string;
      /**
       * Driver-defined device type.
       */
      device_type: string;
      /**
       * Optional opaque driver configuration.
       */
      driver_config?: JsonValue | null;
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
