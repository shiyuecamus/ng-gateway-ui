// Generated from the Rust management commissioning-edit contract.

export type EditActivation =
  | 'disabled'
  | 'in_session'
  | 'reconnect'
  | 'removed'
  | 'start';
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * A review never implies a database write to the installed topology.
 */
export interface CommissioningEditView {
  applications: number[];
  channels: EditedChannel[];
  control_targets: number;
  draft_id: string;
  draft_rev: DecimalU64;
  expires_ms: DecimalU64;
  preview_digest: string;
  preview_id: string;
  reconnect_channels: number[];
  retired_grants: number;
  stale_feedback: number;
  storage: PublicationSpaceView;
}
export interface EditedChannel {
  actions: EditCounts;
  activation: EditActivation;
  applied: DecimalU64 | null;
  channel_id: number;
  devices: EditCounts;
  expected: DecimalU64 | null;
  name: string;
  points: EditCounts;
  target: DecimalU64;
  /**
   * Enabled readable members that can produce fresh proof after activation.
   */
  verification_points: number;
}
/**
 * Row counts are split by object role and affected channel.
 */
export interface EditCounts {
  added: number;
  changed: number;
  removed: number;
  retained: number;
}
/**
 * Net occupancy immediately after publication. Later retirement is not assumed.
 */
export interface PublicationSpaceView {
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  ceiling: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  editing_reserve: string;
  /**
   * Independent of authorization and connection readiness.
   */
  fits: boolean;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  onboarding_reserve: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  permanent_after: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  permanent_growth: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  projected: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  remaining: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  shortfall: string;
}
