// Generated from the Rust management point-update contract.

/**
 * Update one point with explicit changes to nullable settings.
 */
export type PointUpdateRequest =
  | [
      number,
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
       * Numeric read, write, or read/write access code.
       */
      access_mode: number;
      /**
       * Logical wire data type.
       */
      data_type: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
      /**
       * Owning device selected for the point.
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
       * Existing point identifier.
       */
      id: number;
      /**
       * Configured key.
       */
      key: string;
      /**
       * Upper bound change. Null clears the configured upper bound.
       */
      max_value?: null | NumericBound;
      /**
       * Lower bound change. Null clears the configured lower bound.
       */
      min_value?: null | NumericBound;
      /**
       * Configured name.
       */
      name: string;
      /**
       * Output data type change. Null clears the override.
       */
      transform_data_type?: DataTypeCode | null;
      /**
       * Whether to negate the transformed value.
       */
      transform_negate: boolean;
      /**
       * Affine offset change. Null clears the override.
       */
      transform_offset?: null | number;
      /**
       * Affine scale change. Null clears the override.
       */
      transform_scale?: null | number;
      /**
       * Numeric point kind, attribute or telemetry.
       */
      type: number;
      /**
       * Unit change. Null clears the configured unit.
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
