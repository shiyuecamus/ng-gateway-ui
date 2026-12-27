// Generated from the Rust management commissioning-access contract.

/**
 * The endpoint does not choose permissions from a mutable device parameter.
 */
export type ControlKind = 'action' | 'point_write';

/**
 * Exact operation kind and installed object, distinct from data subscription.
 */
export interface CommissioningAccessRequest {
  channel_id: number;
  device_id: number;
  operation: ControlKind;
  target_id: number;
}
