// Generated from the Rust management commissioning-review contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * Immutable preview of an entire publication.
 */
export interface CommissioningReviewView {
  /**
   * Installation plan.
   */
  activation: string;
  /**
   * Potential consumers, separately identified by their effective generation.
   */
  applications: RecipientView[];
  /**
   * Last applied revision.
   */
  applied: DecimalU64 | null;
  /**
   * Revision at draft creation, distinct from the current desired state.
   */
  base_revision: DecimalU64 | null;
  /**
   * Totals for all available categories in the comparison.
   */
  breakdown: {
    added?: number;
    changed?: number;
    conflict?: number;
    outside?: number;
    removed?: number;
    retained?: number;
    scope?: number;
    unseen?: number;
  };
  /**
   * The server can admit this nonempty and conflict-free review.
   */
  can_publish: boolean;
  /**
   * Changed installed objects.
   */
  changed: number;
  /**
   * Connection or channel policy will change.
   */
  channel_changed: boolean;
  /**
   * Exact count of publication conflicts.
   */
  conflict_count: number;
  /**
   * First conflicts with navigable source positions.
   */
  conflicts: DifferenceView[];
  /**
   * Selected control grants.
   */
  control_targets: number;
  /**
   * Previous desired revision.
   */
  desired: DecimalU64 | null;
  /**
   * First changes for inline review.
   */
  differences: DifferenceView[];
  /**
   * Reviewed draft.
   */
  draft_id: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  draft_rev: string;
  /**
   * Updated and retired device counts are separate from point changes.
   */
  edited_devices: number;
  /**
   * The reviewed engineering binding will change.
   */
  engineering_changed: boolean;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  expires_ms: string;
  /**
   * Independently qualified receive-only GOOSE sources.
   */
  goose_subscriptions: number;
  /**
   * New commands.
   */
  new_actions: number;
  /**
   * New devices.
   */
  new_devices: number;
  /**
   * New points.
   */
  new_points: number;
  /**
   * Full SHA-256 of the reviewed scope and effects.
   */
  preview_digest: string;
  /**
   * Identifies this reviewed submission.
   */
  preview_id: string;
  /**
   * Exact list of channel interruptions requiring confirmation.
   */
  reconnect_channels: number[];
  /**
   * Explicit removals.
   */
  removed: number;
  removed_devices: number;
  /**
   * Report blocks requiring formal configuration and GI at activation.
   */
  report_activation: number;
  /**
   * Exact archived revision, only for a historical proposal.
   */
  restored_from: DecimalU64 | null;
  /**
   * Preserved objects.
   */
  retained: number;
  /**
   * Count of previous application control grants retired by the change.
   */
  retired_grants: number;
  /**
   * Count of feedback links that must be configured again.
   */
  stale_feedback: number;
  storage: PublicationSpaceView;
  /**
   * Definitions without process observations.
   */
  unobserved: number;
}
/**
 * Actual application affected by this configuration. This is not an acknowledgement.
 */
export interface RecipientView {
  /**
   * Whether the application subscribes to all devices.
   */
  all_devices: boolean;
  /**
   * Last activated revision, if available.
   */
  applied: DecimalU64 | null;
  /**
   * Configured to run.
   */
  enabled: boolean;
  /**
   * Installed application identifier.
   */
  id: number;
  /**
   * Application name.
   */
  name: string;
  /**
   * Registered northward plugin.
   */
  plugin: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  revision: string;
}
/**
 * One exact source position and its proposed effect.
 */
export interface DifferenceView {
  /**
   * Installed subject when present.
   */
  existing_id: null | number;
  /**
   * Business key or command.
   */
  key: string;
  /**
   * Stable row within the source.
   */
  ordinal: number;
  /**
   * Stable reason code.
   */
  reason: string;
  /**
   * Sealed acquisition identifier.
   */
  source_id: string;
}
/**
 * Net occupancy immediately after publication. Later retirement is not assumed.
 */
export interface PublicationSpaceView {
  /**
   * Current ceiling after preserving working room for both classes.
   */
  ceiling: string;
  /**
   * Reserved for incoming management proposals.
   */
  editing_reserve: string;
  /**
   * Independent of authorization and connection readiness.
   */
  fits: boolean;
  /**
   * Reserved for incoming engineering sessions.
   */
  onboarding_reserve: string;
  /**
   * Protected history and engineering sources, including this change.
   */
  permanent_after: string;
  /**
   * Bytes that become permanent through this operation.
   */
  permanent_growth: string;
  /**
   * Projected total with the current review retired.
   */
  projected: string;
  /**
   * Capacity remaining under the projected ceiling.
   */
  remaining: string;
  /**
   * The explicit shortfall when this change is too large.
   */
  shortfall: string;
}
