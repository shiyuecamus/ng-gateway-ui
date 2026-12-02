// Generated from the Rust management system-logs contract.

/**
 * Current files in the configured directory.
 */
export interface SystemLogsView {
  /**
   * Files ordered by modification time and basename.
   */
  files: LogFileView[];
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
