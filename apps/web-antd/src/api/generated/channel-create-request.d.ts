// Generated from the Rust management channel-create contract.

/**
 * Initial channel configuration. Enabling a channel also requires activation authority.
 */
export type ChannelCreateRequest =
  | [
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
    ]
  | [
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
      number,
    ]
  | {
      /**
       * Numeric active collection or passive reporting mode.
       */
      collection_type: number;
      /**
       * Connection timeouts and reconnect policy.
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
       * Configuration interpreted by the selected driver.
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
       * Channel name.
       */
      name: string;
      /**
       * Polling period in milliseconds.
       */
      period?: null | number;
      /**
       * Numeric report-on-change or report-always mode.
       */
      report_type: number;
      /**
       * Initial state. Zero enables collection and one disables it. Omission enables it.
       */
      status?: number;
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
