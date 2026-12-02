// Generated from the Rust management ws-metrics contract.

/**
 * Change the selection on a metrics connection.
 */
export type WsMetricsRequest =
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
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * The resource scope of an authenticated metrics subscription.
 */
export type MetricsScope = 'app' | 'channel' | 'device' | 'global';
