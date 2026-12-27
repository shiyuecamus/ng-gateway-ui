// Generated from the Rust management commissioning-versions contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * Stable history with independent activation state.
 */
export interface CommissioningVersionsView {
  applied: DecimalU64 | null;
  before: DecimalU64 | null;
  channel_id: number;
  head: DecimalU64;
  versions: VersionView[];
}
/**
 * Metadata is safe to display before loading a potentially large archive.
 */
export interface VersionView {
  /**
   * Exact stored length.
   */
  bytes: number;
  /**
   * Absent for an ordinary maintenance edit.
   */
  change_id: null | string;
  /**
   * SHA-256 of the version archive, including the reviewed origins.
   */
  content_sha256: string;
  /**
   * Original creation time.
   */
  created_ms: string;
  /**
   * Absent on a normal publication.
   */
  restored_from: DecimalU64 | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  revision: string;
}
