// Generated from the Rust management ws-monitor contract.

/**
 * One complete client message. Both stream endpoints share exactly the same control grammar.
 */
export type WsMonitorRequest = MonitorRequest | StreamControl;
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
 * Change the selected devices on an authenticated monitor connection.
 */
export type MonitorRequest =
  | {
      /**
       * Request identity used to fence late snapshots.
       */
      request_id: string;
      type: 'unsubscribe';
    }
  | {
      /**
       * Restrict the device selection to this channel when present.
       */
      channel_id?: null | number;
      /**
       * Devices requested by the authenticated caller.
       */
      device_ids: number[];
      /**
       * Request identity used to fence late snapshots.
       */
      request_id: string;
      /**
       * A topology-stable selection, evaluated by the server before observation.
       */
      selection:
        | {
            kind: 'all';
          }
        | {
            kind: 'page';
            limit: number;
            offset: number;
            query: string;
            scope?: MonitorScope | null;
          }
        | {
            kind: 'points';
            point_ids: number[];
          };
      type: 'subscribe';
    };
/**
 * Stable wire namespaces.
 */
export type MonitorScope = 'client' | 'server' | 'shared' | 'telemetry';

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
