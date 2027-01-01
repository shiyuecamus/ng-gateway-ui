// Generated from the Rust management commissioning-change contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * Activation state of a persisted configuration revision.
 */
export type ConfigurationStateView =
  | 'activating'
  | 'active'
  | 'blocked'
  | 'confirming'
  | 'disabled'
  | 'failed'
  | 'pending';

/**
 * A committed transaction and its per-channel outcomes.
 */
export interface CommissioningChangeView {
  /**
   * Publication idempotency identity.
   */
  change_id: string;
  /**
   * All committed channel targets.
   */
  channels: ChannelOutcome[];
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  committed_ms: string;
  /**
   * Reviewed draft.
   */
  draft_id: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  draft_rev: string;
  /**
   * Authorization is always rechecked on the selected operation.
   */
  evidence: 'readback' | 'samples' | 'summary';
}
/**
 * Separate durable configuration and current activation outcome.
 */
export interface ChannelOutcome {
  /**
   * Most recently applied version.
   */
  applied: DecimalU64 | null;
  /**
   * Installed channel.
   */
  channel_id: number;
  /**
   * Latest desired version.
   */
  desired: DecimalU64 | null;
  /**
   * Failure cause, when available.
   */
  diagnostic: null | string;
  /**
   * Activation state.
   */
  state: ConfigurationStateView | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  target_revision: string;
  /**
   * Latest observation window on this exact change.
   */
  verification: null | VerificationSummary;
}
/**
 * Evidence is bound to a single activation and never inferred from current values.
 */
export interface VerificationSummary {
  /**
   * Only a successful activation can prove commissioning.
   */
  activated: boolean;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  attempt: string;
  /**
   * Host execution that received the observations.
   */
  boot_id: string;
  /**
   * Published change.
   */
  change_id: string;
  /**
   * Activated channel.
   */
  channel_id: number;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  deadline_ms: string;
  /**
   * Actual eligible point count.
   */
  expected: number;
  /**
   * Local drainage completion.
   */
  finished_ms: DecimalU64 | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  gaps: string;
  /**
   * Distinct retained observations.
   */
  observed: number;
  /**
   * Previous immutable run for this change.
   */
  predecessor: null | string;
  /**
   * Qualified current observations.
   */
  qualified: number;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  revision: string;
  /**
   * Immutable verification identity.
   */
  run_id: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  started_ms: string;
  /**
   * Window state independent of activation and transport.
   */
  state: 'active' | 'complete' | 'interrupted' | 'partial';
}
