// Generated from the Rust management action page contract.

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
 * The `data` payload of a successful action page response.
 */
export interface ActionPageView {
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
  records: ActionPageRecord[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One complete action in the management list.
 */
export interface ActionPageRecord {
  /**
   * Driver command.
   */
  command: string;
  /**
   * Owning device identifier.
   */
  device_id: number;
  /**
   * Action identifier.
   */
  id: number;
  /**
   * Persisted input parameters in declaration order.
   */
  inputs: ActionPageParameter[];
  /**
   * Action name.
   */
  name: string;
}
/**
 * One configured input decoded from the persisted action parameters.
 */
export interface ActionPageParameter {
  /**
   * Original numeric wire data type.
   */
  data_type: number;
  /**
   * Optional configured JSON value.
   */
  default_value:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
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
   * Parameter key.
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
   * Parameter display name.
   */
  name: string;
  /**
   * Whether callers must supply the parameter.
   */
  required: boolean;
  /**
   * Optional logical data type after transformation.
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
}
