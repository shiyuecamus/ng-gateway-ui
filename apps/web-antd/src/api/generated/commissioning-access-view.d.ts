// Generated from the Rust management commissioning-access contract.

export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };

/**
 * Per-target application permissions.
 */
export interface CommissioningAccessView {
  /**
   * Reviewable consumers.
   */
  applications: ConsumerView[];
  /**
   * Current channel.
   */
  channel_id: number;
  /**
   * Current device.
   */
  device_id: number;
  /**
   * Opaque grant scope.
   */
  digest: string;
  /**
   * Bindings to the actual configured feedback points.
   */
  feedback: JsonValue[];
  /**
   * At least one dependency needs explicit confirmation before execution.
   */
  feedback_stale: boolean;
  /**
   * Reviewed target label.
   */
  name: string;
  /**
   * Point or action target.
   */
  operation: string;
  /**
   * Desired channel revision.
   */
  revision: string;
  /**
   * Actual target.
   */
  target_id: number;
}
/**
 * One subscribed consumer independent of the application grant.
 */
export interface ConsumerView {
  /**
   * Can submit this particular command.
   */
  granted: boolean;
  /**
   * Application identifier.
   */
  id: number;
  /**
   * Name.
   */
  name: string;
  /**
   * Current configuration revision.
   */
  revision: string;
}
