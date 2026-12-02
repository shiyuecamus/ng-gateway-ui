// Generated from the Rust management control-reconcile contract.

/**
 * Human reconciliation evidence for an existing operation.
 */
export type ControlReconcileRequest =
  | [
      string,
      string,
      (
        | boolean
        | JsonValue[]
        | null
        | number
        | string
        | {
            [k: string]: JsonValue | undefined;
          }
      ),
    ]
  | {
      /**
       * Exact operator-supplied evidence.
       */
      evidence:
        | boolean
        | JsonValue[]
        | null
        | number
        | string
        | {
            [k: string]: JsonValue | undefined;
          };
      /**
       * Fingerprint of the original operation reviewed by the operator.
       */
      expected_fingerprint: string;
      /**
       * Explanation retained in the append-only evidence.
       */
      reason: string;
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
