// Generated from the Rust management action-update contract.

/**
 * Update the action configuration and ordered parameters.
 */
export type ActionUpdateRequest =
  | [
      number,
      number,
      string,
      string,
      ActionParameter[],
      (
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
          }
      ),
    ]
  | {
      /**
       * Driver command.
       */
      command: string;
      /**
       * Owning device.
       */
      device_id: number;
      /**
       * Existing action identifier.
       */
      id: number;
      /**
       * Complete configured input parameters in their declared order.
       */
      inputs: ActionParameter[];
      /**
       * Display name.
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
    };
/**
 * A configured action input on the management wire.
 */
export type ActionParameter =
  | [
      string,
      string,
      0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14,
      boolean,
      JsonValue | null,
      null | NumericBound,
      null | NumericBound,
      DataTypeCode | null,
      null | number,
      null | number,
      boolean,
      (
        | boolean
        | JsonValue[]
        | null
        | number
        | string
        | {
            [k: string]: JsonValue | undefined;
          }
      ),
    ]
  | {
      /**
       * Original numeric wire data type.
       */
      data_type: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
      /**
       * Optional configured JSON value.
       */
      default_value?: JsonValue | null;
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
      max_value?: null | NumericBound;
      /**
       * Optional lower bound.
       */
      min_value?: null | NumericBound;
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
      transform_data_type?: DataTypeCode | null;
      /**
       * Whether to negate the transformed value.
       */
      transform_negate?: boolean;
      /**
       * Optional affine offset.
       */
      transform_offset?: null | number;
      /**
       * Optional affine scale.
       */
      transform_scale?: null | number;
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
