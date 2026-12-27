// Generated from the Rust management engineering-mapping contract.

/**
 * Prepare a complete bounded MMS mapping under the selected immutable source.
 */
export type EngineeringMappingRequest =
  | [number, null | string, PointMapping[], ReportMapping[]]
  | {
      access_point?: null | string;
      points: PointMapping[];
      reports: ReportMapping[];
      server: number;
    };
/**
 * One complete reviewed scalar mapping.
 */
export type PointMapping =
  | [string, string, 0 | 1, null | string, MappingPurpose]
  | {
      key: string;
      name: string;
      purpose: MappingPurpose;
      type: 0 | 1;
      unit?: null | string;
    };
/**
 * A scalar read, parameter write, or governed control, each with its own exact input.
 */
export type MappingPurpose =
  | {
      kind: 'control';
      policy: ControlPolicy;
      target: FieldTarget;
    }
  | {
      kind: 'parameter_write';
      target: FieldTarget;
    }
  | {
      kind: 'read';
      quality?: FieldTarget | null;
      source_time?: FieldTarget | null;
      value: FieldTarget;
    }
  | {
      kind: 'read_write';
      quality?: FieldTarget | null;
      source_time?: FieldTarget | null;
      value: FieldTarget;
      write: FieldTarget;
    };
/**
 * Exact location of a native IEC field.
 */
export type FieldTarget =
  | [null | string, string, string, BrowseComponent[]]
  | {
      domain: string;
      functional_constraint?: null | string;
      logical_node: string;
      path: BrowseComponent[];
    };
/**
 * One native component with ordered array indices.
 */
export type BrowseComponent =
  | [string, number[]]
  | {
      /**
       * Outer-to-inner indices for the selected array prefix.
       *
       * @maxItems 64
       */
      indices: number[];
      /**
       * Exact declaration name.
       */
      name: string;
    };
/**
 * Explicit CO policy and exact wide timeouts.
 */
export type ControlPolicy =
  | [
      number,
      number,
      string,
      boolean,
      boolean,
      boolean,
      null | SelectionClass,
      DecimalU64 | null,
      DecimalU64 | null,
    ]
  | {
      expected_control_model: number;
      interlocking_check: boolean;
      origin_category: number;
      origin_identifier_hex: string;
      sbo_class?: null | SelectionClass;
      selection_timeout_ms?: DecimalU64 | null;
      synchronism_check: boolean;
      termination_timeout_ms?: DecimalU64 | null;
      test: boolean;
    };
/**
 * An independent operator choice for select-before-operate control.
 */
export type SelectionClass = 'operate_many' | 'operate_once';
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * Explicit RCB owner, live identity expectation and ordered points.
 */
export type ReportMapping =
  | [string, string, string, string, ReportReservation, ReportPointMapping[]]
  | {
      domain: string;
      logical_node: string;
      points: ReportPointMapping[];
      report_id: string;
      report_name: string;
      reservation: ReportReservation;
    };
/**
 * Ordered member assignments for one proposal point.
 */
export type ReportPointMapping =
  | [number, number, null | number, null | number]
  | {
      point_index: number;
      quality_member?: null | number;
      time_member?: null | number;
      value_member: number;
    };
/**
 * The requested reservation mechanism, preserving absence versus a timed BR.
 */
export type ReportReservation =
  | {
      kind: 'br_implicit_no_reservation_field';
    }
  | {
      kind: 'br_timed';
      seconds: number;
    }
  | {
      kind: 'ur_unreserved';
    };
