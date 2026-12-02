// Generated from the Rust management control-history page contract.

export type ControlHistoryCursorText = string;

/**
 * One newest-first slice of the authorized operation history.
 */
export interface ControlHistoryPageView {
  /**
   * Matching operations in descending sequence order.
   */
  items: ControlHistoryRecord[];
  /**
   * Opaque continuation when another matching row exists within this window.
   */
  next_cursor: ControlHistoryCursorText | null;
}
/**
 * Retained operation metadata suitable for bounded history discovery.
 */
export interface ControlHistoryRecord {
  /**
   * Physical authority established when the operation was registered.
   */
  authority_id: string;
  /**
   * Source channel identifier.
   */
  channel_id: number;
  /**
   * Registration UTC time.
   */
  created_at: string;
  /**
   * Source device identifier.
   */
  device_id: number;
  /**
   * Durable operation identifier used by the independent details route.
   */
  operation_id: string;
  /**
   * Actor recorded when the operation was registered.
   */
  principal: string;
  /**
   * Permanent insertion sequence, encoded as unsigned decimal text.
   */
  record_sequence: string;
  /**
   * Original operation scope.
   */
  scope: string;
  /**
   * Currently retained operation state.
   */
  state:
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
   * UTC time of the most recent durable change.
   */
  updated_at: string;
}
