// Generated from the Rust management ws-metrics contract.

/**
 * One complete client message. Both stream endpoints share exactly the same control grammar.
 */
export type WsMetricsRequest = MetricsRequest | StreamControl;
/**
 * Application-level credit on an authenticated connection.
 */
export type StreamControl =
  | {
      receipts: StreamReceipt[];
      sequence: DecimalU64;
      type: 'ack';
    }
  | {
      ts: number;
      type: 'ping';
    };
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * Change the selection on a metrics connection.
 */
export type MetricsRequest =
  | {
      /**
       * Resource identity for the three scoped subscriptions.
       */
      id?: null | number;
      /**
       * Requested update cadence in milliseconds.
       */
      interval_ms?: DecimalU64 | null;
      /**
       * Identity used to reject stale snapshots after a selection changes.
       */
      request_id: string;
      /**
       * Resource selected by this request.
       */
      scope: 'app' | 'channel' | 'device' | 'global';
      type: 'subscribe';
    }
  | {
      /**
       * Scoped resource to remove when provided.
       */
      id?: null | number;
      /**
       * Identity of the subscription update.
       */
      request_id: string;
      /**
       * Scope to remove when provided.
       */
      scope?: MetricsScope | null;
      type: 'unsubscribe';
    };
/**
 * The resource scope of an authenticated metrics subscription.
 */
export type MetricsScope = 'app' | 'channel' | 'device' | 'global';

/**
 * Receipt for one exact fragment in a batch, in delivery order.
 */
export interface StreamReceipt {
  /**
   * Contiguous zero-based part number.
   */
  part: number;
  /**
   * A final fragment requires Applied and an intermediate one requires Staged.
   */
  state: 'applied' | 'staged';
  /**
   * Server-issued immutable transfer identity, unique across connections.
   */
  transfer_id: string;
}
