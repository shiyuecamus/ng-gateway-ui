// Generated from the Rust management ws-monitor contract.

/**
 * Change the selected devices on an authenticated monitor connection.
 */
export type WsMonitorRequest =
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
      type: 'subscribe';
    };
