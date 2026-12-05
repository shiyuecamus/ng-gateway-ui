// Generated from the Rust management action-update contract.

/**
 * Update the action configuration and ordered parameters.
 */
export type ActionUpdateRequest =
  | [number, number, string, string, ActionParameter[]]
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
      null | number,
      null | number,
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
      max_value?: null | number;
      /**
       * Optional lower bound.
       */
      min_value?: null | number;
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
