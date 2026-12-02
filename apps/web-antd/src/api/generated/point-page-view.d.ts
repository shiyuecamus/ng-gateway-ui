// Generated from the Rust management point page contract.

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
 * The `data` payload of a successful point page response.
 */
export interface PointPageView {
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
  records: PointPageRecord[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One complete point in the management list.
 */
export interface PointPageRecord {
  /**
   * Original numeric access mode.
   */
  access_mode: number;
  /**
   * Original numeric wire data type.
   */
  data_type: number;
  /**
   * Owning device identifier.
   */
  device_id: number;
  /**
   * Driver-specific configuration JSON.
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
   * Point identifier.
   */
  id: number;
  /**
   * Point key.
   */
  key: string;
  /**
   * Optional upper bound.
   */
  max_value: null | number;
  /**
   * Optional lower bound.
   */
  min_value: null | number;
  /**
   * Point name.
   */
  name: string;
  /**
   * Optional logical type after transformation.
   */
  transform_data_type: null | number;
  /**
   * Whether to negate the transformed value.
   */
  transform_negate: boolean;
  /**
   * Optional affine offset.
   */
  transform_offset: null | number;
  /**
   * Optional affine scale.
   */
  transform_scale: null | number;
  /**
   * Original numeric point kind.
   */
  type: number;
  /**
   * Optional physical unit.
   */
  unit: null | string;
}
