// Generated from the Rust management engineering-capture contract.

/**
 * Select a live association and exact MMS domains for a capture.
 */
export type EngineeringCaptureRequest =
  | [number, string, [string, ...string[]]]
  | {
      /**
       * Installed channel that owns the requested association.
       */
      channel_id: number;
      /**
       * Positive installed revision verified by the original capture owner.
       */
      configuration_revision: string;
      /**
       * Explicit MMS domains to observe.
       *
       * @minItems 1
       * @maxItems 256
       */
      domains: [string, ...string[]];
    };
