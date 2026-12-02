// Generated from the Rust management engineering-compare contract.

/**
 * Compare two original sources over an explicit set of MMS domains.
 */
export type EngineeringCompareRequest =
  | [
      (
        | [string, number]
        | {
            /**
             * Exact SHA-256 identity of the original source.
             */
            digest: string;
            /**
             * Server position in this source graph.
             */
            server: number;
          }
      ),
      (
        | [string, number]
        | {
            /**
             * Exact SHA-256 identity of the original source.
             */
            digest: string;
            /**
             * Server position in this source graph.
             */
            server: number;
          }
      ),
      [string, ...string[]],
      ComparisonStatusView[],
      number,
      number,
    ]
  | {
      /**
       * Asset providing the declarations.
       */
      declaration:
        | [string, number]
        | {
            /**
             * Exact SHA-256 identity of the original source.
             */
            digest: string;
            /**
             * Server position in this source graph.
             */
            server: number;
          };
      /**
       * Exact domains selected from both sources.
       *
       * @minItems 1
       * @maxItems 256
       */
      domains: [string, ...string[]];
      /**
       * Maximum matching facts in this page.
       */
      limit: number;
      /**
       * Asset providing observations made by the host.
       */
      observation:
        | [string, number]
        | {
            /**
             * Exact SHA-256 identity of the original source.
             */
            digest: string;
            /**
             * Server position in this source graph.
             */
            server: number;
          };
      /**
       * Number of matching facts preceding this page.
       */
      offset: number;
      /**
       * Empty selects all outcomes while leaving the complete summary unchanged.
       */
      statuses: ComparisonStatusView[];
    };
/**
 * Agreement describes only one fact; it never grants conformance or control authority.
 */
export type ComparisonStatusView =
  | 'agreement'
  | 'conflict'
  | 'declared_only'
  | 'observed_only'
  | 'unknown';
