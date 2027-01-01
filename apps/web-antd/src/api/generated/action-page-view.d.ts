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
  records: ActionDetailView[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One complete action in the management list.
 */
export interface ActionDetailView {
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
  inputs: ActionParameter[];
  /**
   * Action name.
   */
  name: string;
  /**
   * Exact target carried separately from parameter-bound write addresses.
   */
  target:
    | {
        effect:
          | {
              kind: 'authority';
            }
          | {
              kind: 'nodes';
              /**
               * @minItems 1
               */
              nodes: [string, ...string[]];
            };
        kind: 'opcua_method';
        output_limit: number;
        signature: {
          declaration: string;
          defaults: {
            name: string;
            value: JsonValue;
          }[];
          inputs: {
            data_type: DataTypeCode | null;
            dimensions: number[];
            name: string;
            optional: boolean;
            type_id: string;
            value_rank: number;
          }[];
          method_id: string;
          object_id: string;
          outputs: {
            data_type: DataTypeCode | null;
            dimensions: number[];
            name: string;
            optional: boolean;
            type_id: string;
            value_rank: number;
          }[];
          server_uri: string;
          types: {
            base_type_id: string;
            definition:
              | {
                  data_type: DataTypeCode;
                  kind: 'scalar';
                }
              | {
                  encoding_id: string;
                  fields: {
                    field: {
                      data_type: DataTypeCode | null;
                      dimensions: number[];
                      name: string;
                      optional: boolean;
                      type_id: string;
                      value_rank: number;
                    };
                    max_string_length: number;
                  }[];
                  kind: 'structure';
                  optional_fields: boolean;
                }
              | {
                  kind: 'enumeration';
                  literals: {
                    name: string;
                    value: number;
                  }[];
                };
            name: string;
            type_id: string;
          }[];
        };
      }
    | {
        kind: 'parameters';
      };
}
/**
 * A configured action input on the management wire.
 */
export interface ActionParameter {
  /**
   * Original numeric wire data type.
   */
  data_type: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
  /**
   * Optional configured JSON value.
   */
  default_value: JsonValue | null;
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
  max_value: null | NumericBound;
  /**
   * Optional lower bound.
   */
  min_value: null | NumericBound;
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
}
