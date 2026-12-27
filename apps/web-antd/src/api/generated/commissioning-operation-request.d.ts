// Generated from the Rust management commissioning-operation contract.

/**
 * One explicit command sent to an accepted lab session.
 */
export type CommissioningOperationRequest =
  | [
      string,
      string,
      'browse' | 'counter' | 'general' | 'mms' | 'services',
      null | string,
      null | number,
      null | number,
      [string, ...string[]],
    ]
  | [
      string,
      string,
      'browse' | 'counter' | 'general' | 'mms' | 'services',
      null | string,
      null | number,
      null | number,
    ]
  | {
      /**
       * Known station address, without broadcast.
       */
      ca?: null | number;
      /**
       * One to 256 exact logical device names for an MMS capture. Omit for other commands.
       *
       * @minItems 1
       * @maxItems 256
       */
      domains?: [string, ...string[]];
      /**
       * Original draft identifier.
       */
      draft_id: string;
      /**
       * Expected draft head after the previous command.
       */
      expected_draft_rev: string;
      /**
       * Select one operation.
       */
      operation: 'browse' | 'counter' | 'general' | 'mms' | 'services';
      /**
       * Stable directory coordinate.
       */
      parent?: null | string;
      /**
       * General interrogation qualifier or read-only counter group.
       */
      qualifier?: null | number;
    };
