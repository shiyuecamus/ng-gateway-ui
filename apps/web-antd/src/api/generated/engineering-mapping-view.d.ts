// Generated from the Rust management engineering-mapping contract.

export type Sha256Digest = string;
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

/**
 * Bounded standalone mapping review with ordered device and point projections.
 */
export interface EngineeringMappingView {
  access_point: null | string;
  devices: MappedDeviceView[];
  digest: Sha256Digest;
  points: MappedPointView[];
  reports: MappedReportView[];
  server: number;
}
/**
 * Existing protocol domain corresponding to one proposed device ordinal.
 */
export interface MappedDeviceView {
  /**
   * Declared instance where established by the original source.
   */
  declared_instance: null | string;
  /**
   * Complete effective protocol domain.
   */
  domain: string;
}
/**
 * Compiled point proposal with its original driver-owned payload.
 */
export interface MappedPointView {
  /**
   * Reviewed point access mode.
   */
  access_mode: number;
  /**
   * Exact compiled Gateway scalar type.
   */
  data_type: number;
  /**
   * Index of the proposed device.
   */
  device_index: number;
  /**
   * Native payload validated by the installed driver.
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
   * Reviewed key within the proposed device.
   */
  key: string;
  /**
   * Reviewed display name.
   */
  name: string;
  /**
   * Attribute or telemetry category.
   */
  type: 0 | 1;
  /**
   * Operator label for the unit, if present.
   */
  unit: null | string;
}
/**
 * Report reference and ordered native selectors compiled into the driver schema.
 */
export interface MappedReportView {
  conf_rev: number;
  data_set: JsonValue;
  kind: string;
  members: JsonValue[];
  points: ReportPointMapping[];
  rcb: JsonValue;
  report_id: string;
  reservation: ReportReservation;
}
/**
 * Ordered member assignments for one proposal point.
 */
export interface ReportPointMapping {
  point_index: number;
  quality_member: null | number;
  time_member: null | number;
  value_member: number;
}
