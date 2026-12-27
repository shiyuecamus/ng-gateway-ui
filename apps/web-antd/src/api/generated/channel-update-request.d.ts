// Generated from the Rust management channel-update contract.

/**
 * Replace the configured channel and connection policy at the existing update route.
 */
export type ChannelUpdateRequest =
  | [
      number,
      string,
      number,
      number,
      null | number,
      number,
      (
        | [
            string,
            string,
            string,
            (
              | [
                  null | number,
                  string,
                  string,
                  number,
                  number,
                  DecimalU64 | null,
                ]
              | [null | number, string, string, number, number]
              | [null | number, string, string, number]
              | [null | number, string, string]
              | [null | number, string]
              | [null | number]
              | never[]
              | {
                  /**
                   * Initial elapsed time before the next try, as decimal milliseconds.
                   */
                  initial_interval_ms?: string;
                  /**
                   * Maximum retry count. Null allows retries without an attempt limit.
                   */
                  max_attempts?: null | number;
                  /**
                   * Optional retry time limit, as decimal milliseconds.
                   */
                  max_elapsed_time_ms?: DecimalU64 | null;
                  /**
                   * A lossless unsigned 64-bit integer on the management wire.
                   */
                  max_interval_ms?: string;
                  /**
                   * Exponential backoff multiplier.
                   */
                  multiplier?: number;
                  /**
                   * Fractional randomization factor.
                   */
                  randomization_factor?: number;
                }
            ),
          ]
        | [string, string, string]
        | [string, string]
        | [string]
        | never[]
        | {
            /**
             * Optional reconnect settings.
             */
            backoff?:
              | [
                  null | number,
                  string,
                  string,
                  number,
                  number,
                  DecimalU64 | null,
                ]
              | [null | number, string, string, number, number]
              | [null | number, string, string, number]
              | [null | number, string, string]
              | [null | number, string]
              | [null | number]
              | never[]
              | {
                  /**
                   * Initial elapsed time before the next try, as decimal milliseconds.
                   */
                  initial_interval_ms?: string;
                  /**
                   * Maximum retry count. Null allows retries without an attempt limit.
                   */
                  max_attempts?: null | number;
                  /**
                   * Optional retry time limit, as decimal milliseconds.
                   */
                  max_elapsed_time_ms?: DecimalU64 | null;
                  /**
                   * A lossless unsigned 64-bit integer on the management wire.
                   */
                  max_interval_ms?: string;
                  /**
                   * Exponential backoff multiplier.
                   */
                  multiplier?: number;
                  /**
                   * Fractional randomization factor.
                   */
                  randomization_factor?: number;
                };
            /**
             * A lossless unsigned 64-bit integer on the management wire.
             */
            connect_timeout_ms?: string;
            /**
             * A lossless unsigned 64-bit integer on the management wire.
             */
            read_timeout_ms?: string;
            /**
             * A lossless unsigned 64-bit integer on the management wire.
             */
            write_timeout_ms?: string;
          }
      ),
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
      string[],
    ]
  | {
      /**
       * Numeric active collection or passive reporting mode.
       */
      collection_type: number;
      /**
       * Complete connection policy including its retry defaults.
       */
      connection_policy:
        | [
            string,
            string,
            string,
            (
              | [
                  null | number,
                  string,
                  string,
                  number,
                  number,
                  DecimalU64 | null,
                ]
              | [null | number, string, string, number, number]
              | [null | number, string, string, number]
              | [null | number, string, string]
              | [null | number, string]
              | [null | number]
              | never[]
              | {
                  /**
                   * Initial elapsed time before the next try, as decimal milliseconds.
                   */
                  initial_interval_ms?: string;
                  /**
                   * Maximum retry count. Null allows retries without an attempt limit.
                   */
                  max_attempts?: null | number;
                  /**
                   * Optional retry time limit, as decimal milliseconds.
                   */
                  max_elapsed_time_ms?: DecimalU64 | null;
                  /**
                   * A lossless unsigned 64-bit integer on the management wire.
                   */
                  max_interval_ms?: string;
                  /**
                   * Exponential backoff multiplier.
                   */
                  multiplier?: number;
                  /**
                   * Fractional randomization factor.
                   */
                  randomization_factor?: number;
                }
            ),
          ]
        | [string, string, string]
        | [string, string]
        | [string]
        | never[]
        | {
            /**
             * Optional reconnect settings.
             */
            backoff?:
              | [
                  null | number,
                  string,
                  string,
                  number,
                  number,
                  DecimalU64 | null,
                ]
              | [null | number, string, string, number, number]
              | [null | number, string, string, number]
              | [null | number, string, string]
              | [null | number, string]
              | [null | number]
              | never[]
              | {
                  /**
                   * Initial elapsed time before the next try, as decimal milliseconds.
                   */
                  initial_interval_ms?: string;
                  /**
                   * Maximum retry count. Null allows retries without an attempt limit.
                   */
                  max_attempts?: null | number;
                  /**
                   * Optional retry time limit, as decimal milliseconds.
                   */
                  max_elapsed_time_ms?: DecimalU64 | null;
                  /**
                   * A lossless unsigned 64-bit integer on the management wire.
                   */
                  max_interval_ms?: string;
                  /**
                   * Exponential backoff multiplier.
                   */
                  multiplier?: number;
                  /**
                   * Fractional randomization factor.
                   */
                  randomization_factor?: number;
                };
            /**
             * A lossless unsigned 64-bit integer on the management wire.
             */
            connect_timeout_ms?: string;
            /**
             * A lossless unsigned 64-bit integer on the management wire.
             */
            read_timeout_ms?: string;
            /**
             * A lossless unsigned 64-bit integer on the management wire.
             */
            write_timeout_ms?: string;
          };
      /**
       * Explicit replacement fields for the selected driver.
       */
      driver_config:
        | boolean
        | JsonValue[]
        | null
        | number
        | string
        | {
            [k: string]: JsonValue | undefined;
          };
      /**
       * Selected installed driver.
       */
      driver_id: number;
      /**
       * Existing channel identifier.
       */
      id: number;
      /**
       * Channel name.
       */
      name: string;
      /**
       * Polling period. Null clears it when using passive reporting.
       */
      period: null | number;
      /**
       * Numeric report-on-change or report-always mode.
       */
      report_type: number;
      /**
       * Unchanged top-level fields of the exact original driver configuration.
       * Empty requests a full replacement. A key cannot be supplied and retained.
       */
      retained_driver_fields: string[];
    };
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };
