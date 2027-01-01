// Generated from the Rust management point-create contract.

/**
 * Create a point under the selected device.
 */
export type PointCreateRequest =
  | [
      number,
      string,
      string,
      number,
      0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14,
      number,
      null | string,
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
       * Read, write or read/write access.
       */
      access_mode: number;
      /**
       * Native value type.
       */
      data_type: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
      /**
       * Owning device.
       */
      device_id: number;
      /**
       * Driver-owned configuration, whose keys follow that driver's schema.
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
       * Unique configured key on this device.
       */
      key: string;
      /**
       * Physical upper bound.
       */
      max_value?: null | NumericBound;
      /**
       * Physical lower bound.
       */
      min_value?: null | NumericBound;
      /**
       * Point name.
       */
      name: string;
      /**
       * Value type after transformation.
       */
      transform_data_type?: DataTypeCode | null;
      /**
       * Negation after affine conversion.
       */
      transform_negate: boolean;
      /**
       * Transform offset.
       */
      transform_offset?: null | number;
      /**
       * Transform scale.
       */
      transform_scale?: null | number;
      /**
       * Attribute or telemetry kind.
       */
      type: number;
      /**
       * Physical unit.
       */
      unit?: null | string;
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
