// Generated from the Rust management commissioning-grant contract.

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
 * Change exactly one control target after reviewing the current consumers.
 */
export interface CommissioningGrantRequest {
  /**
   * Exact sorted app identifiers.
   */
  applications: number[];
  /**
   * Current channel.
   */
  channel_id: number;
  /**
   * Current device.
   */
  device_id: number;
  /**
   * Scope digest from the read operation.
   */
  expected_digest: string;
  /**
   * Replace existing conditions only when this list is supplied.
   */
  feedback?: JsonValue[] | null;
  /**
   * Typed resource kind.
   */
  operation: 'action' | 'point_write';
  /**
   * Operator reason.
   */
  reason: string;
  /**
   * Existing point or action.
   */
  target_id: number;
}
