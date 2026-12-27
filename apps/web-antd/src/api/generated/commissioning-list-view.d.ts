// Generated from the Rust management commissioning-list contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

export interface CommissioningListView {
  cursor: null | string;
  items: DraftListItem[];
}
/**
 * A recent draft summary without configuration data.
 */
export interface DraftListItem {
  /**
   * A committed item reopens its receipt. It cannot be edited as a draft.
   */
  change_id: null | string;
  /**
   * Previously installed channel.
   */
  channel_id: null | number;
  /**
   * Previously installed device.
   */
  device_id: null | number;
  /**
   * Local identity.
   */
  draft_id: string;
  /**
   * Editable revision.
   */
  draft_rev: string;
  /**
   * Last resumable time.
   */
  expires_ms: string;
  /**
   * Target label when present.
   */
  name: null | string;
  /**
   * Selected driver.
   */
  protocol: 'iec104' | 'iec61850' | 'opcua';
  /**
   * Archived revision proposed as a new commit.
   */
  restored_from: DecimalU64 | null;
  /**
   * Number of selected items.
   */
  selected: number;
}
