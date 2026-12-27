// Generated from the Rust management control-submit contract.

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
 * Submit one explicitly addressed command on the originally displayed active revision.
 */
export interface ControlSubmitRequest {
  /**
   * Reviewed channel identity.
   */
  expected_channel_id: number;
  /**
   * Canonical positive decimal revision.
   */
  expected_configuration_revision: string;
  /**
   * Reviewed device identity.
   */
  expected_device_id: number;
  /**
   * Immutable client key for replay.
   */
  idempotency_key: string;
  /**
   * A single business value or a named argument object.
   */
  input:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * The operation controls the required authorization.
   */
  operation: 'action' | 'point_write';
  /**
   * Point ID for a write or action ID for a named command.
   */
  target_id: number;
  /**
   * Total caller budget including upload and validation.
   */
  timeout_ms?: null | number;
}
