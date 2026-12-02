// Generated from the Rust management control-reconcile contract.

export type ControlFootprintView =
  | {
      end_exclusive: string;
      kind: 'range';
      space: string;
      start: string;
    }
  | {
      key: string;
      kind: 'object';
      space: string;
    }
  | {
      kind: 'wholeAuthority';
    };
export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };
export type ControlSendPhase =
  | 'action'
  | 'cancel'
  | 'operate'
  | 'parameterWrite'
  | 'select'
  | 'selectWithValue';

/**
 * Borrow the retained operation while writing its management response.
 */
export interface ControlReconcileView {
  /**
   * Exact physical authority binding revision.
   */
  authority_binding_revision: string;
  binding: ControlBindingView;
  /**
   * Recorded cancellation intent, when present.
   */
  cancellation: ControlCancellationView | null;
  /**
   * Original source channel.
   */
  channel_id: number;
  /**
   * Original client evidence as it was retained.
   */
  client_request:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Completion fingerprint, when the original invocation has completed.
   */
  completion_fingerprint: null | string;
  /**
   * Exact configuration revision used to accept the operation.
   */
  configuration_revision: string;
  /**
   * Registration time.
   */
  created_at: string;
  /**
   * Original absolute send deadline.
   */
  deadline: string;
  /**
   * Original source device.
   */
  device_id: number;
  /**
   * Exact number of retained events.
   */
  event_count: string;
  /**
   * Immutable operation fingerprint.
   */
  fingerprint: string;
  /**
   * Original business deduplication key.
   */
  idempotency_key: string;
  /**
   * Durable operation identity.
   */
  operation_id: string;
  /**
   * Latest protocol phase for which an action was admitted.
   */
  phase: ControlSendPhase | null;
  /**
   * Historical bits of admitted phases.
   */
  phase_mask: number;
  /**
   * Authenticated actor recorded when the operation was registered.
   */
  principal: string;
  /**
   * Original operation scope.
   */
  scope: string;
  /**
   * Current retained operation state.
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
   * Original target evidence as it was retained.
   */
  target_snapshot:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Last durable change.
   */
  updated_at: string;
}
/**
 * Complete physical exclusion scope.
 */
export interface ControlBindingView {
  authority_id: string;
  footprints: ControlFootprintView[];
  requires_release: boolean;
  requires_termination: boolean;
}
/**
 * One retained cancellation intent and its original actor.
 */
export interface ControlCancellationView {
  /**
   * Cancellation business identity.
   */
  idempotency_key: string;
  /**
   * Original authenticated operator.
   */
  principal: string;
  /**
   * Original operator reason.
   */
  reason: string;
  /**
   * Durable identity of the cancellation.
   */
  request_id: string;
  /**
   * Accepted intent time.
   */
  requested_at: string;
}
