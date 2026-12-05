// Generated from the Rust management device page contract.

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
 * The `data` payload of a successful device page response.
 */
export interface DevicePageView {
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
  records: DeviceDetailView[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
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
