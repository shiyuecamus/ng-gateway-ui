// Generated from the Rust management control-cancel contract.

/**
 * Authenticated operator intent to cancel an existing operation.
 */
export type ControlCancelRequest =
  | [string, string, string]
  | {
      /**
       * Fingerprint of the original operation reviewed by the operator.
       */
      expected_fingerprint: string;
      /**
       * Independent cancellation identity, reused for retries.
       */
      idempotency_key: string;
      /**
       * Explicit bounded operator reason.
       */
      reason: string;
    };
