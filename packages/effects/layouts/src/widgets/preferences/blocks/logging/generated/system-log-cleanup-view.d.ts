// Generated from the Rust management system-log-cleanup contract.

/**
 * The retained result of a log cleanup request.
 */
export interface SystemLogCleanupView {
  /**
   * Files selected by the original cleanup policy.
   */
  deleted: LogFileView[];
  /**
   * Exact sum of removed or selected file bytes.
   */
  freed_bytes: string;
  /**
   * Basenames protected from cleanup while they may still be active.
   *
   * @minItems 1
   */
  protected_active?: [string, ...string[]];
}
/**
 * One admitted application log file.
 */
export interface LogFileView {
  /**
   * Exact filesystem modification time in Unix milliseconds.
   */
  modified_at: string;
  /**
   * Basename in the configured log directory.
   */
  name: string;
  /**
   * Exact file bytes.
   */
  size: string;
}
