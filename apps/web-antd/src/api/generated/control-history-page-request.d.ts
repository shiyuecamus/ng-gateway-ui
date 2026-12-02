// Generated from the Rust management control-history page contract.

/**
 * Requested history audience. The host resolves and authorizes this selection.
 */
export type HistoryAudience = 'all' | 'mine';
export type ControlHistoryCursorText = string;
export type ControlHistoryState =
  | 'awaitingTermination'
  | 'cancelled'
  | 'dispatching'
  | 'expired'
  | 'failedBeforeDispatch'
  | 'indeterminate'
  | 'partialProtocolCompleted'
  | 'partialServiceAccepted'
  | 'protocolRejected'
  | 'protocolSucceeded'
  | 'registered'
  | 'releasePending'
  | 'releasePendingLate'
  | 'resolvedByOperator'
  | 'selected'
  | 'serviceAccepted';

/**
 * Filters and continuation supplied by an operator browsing retained history.
 */
export interface ControlHistoryPageRequest {
  /**
   * Requested audience, with the authenticated actor's own history as default.
   */
  audience?: HistoryAudience | null;
  /**
   * Exact physical authority identifier.
   */
  authority_id?: null | string;
  /**
   * Exact southward channel identifier.
   */
  channel_id?: null | number;
  /**
   * Opaque continuation issued for the same effective filter and authority.
   */
  cursor?: ControlHistoryCursorText | null;
  /**
   * Exact southward device identifier.
   */
  device_id?: null | number;
  /**
   * Inclusive lower bound on operation creation time.
   */
  from?: null | string;
  /**
   * Maximum number of matching operations requested in this page.
   */
  limit?: null | number;
  /**
   * Exact operation state. This is mutually exclusive with unresolved-only filtering.
   */
  state?: ControlHistoryState | null;
  /**
   * Include only unresolved operations when true.
   */
  unresolved_only?: boolean | null;
  /**
   * Exclusive upper bound on operation creation time.
   */
  until?: null | string;
}
