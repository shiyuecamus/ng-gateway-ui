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
export type NumericBound = number | string;
export type DataTypeCode =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14;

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
  records: PointDetailView[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One complete point configuration returned by detail, list and page.
 */
export interface PointDetailView {
  /**
   * Original numeric access mode.
   */
  access_mode: number;
  /**
   * Original numeric wire data type.
   */
  data_type: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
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
  max_value: null | NumericBound;
  /**
   * Optional lower bound.
   */
  min_value: null | NumericBound;
  /**
   * Point name.
   */
  name: string;
  /**
   * Optional logical type after transformation.
   */
  transform_data_type: DataTypeCode | null;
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
