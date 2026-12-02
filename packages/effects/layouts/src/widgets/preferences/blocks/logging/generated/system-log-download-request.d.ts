// Generated from the Rust management system-log-download contract.

/**
 * Select log files for the streamed ZIP response.
 */
export type SystemLogDownloadRequest =
  | [string[]]
  | {
      /**
       * Selected basenames, limited and validated by the log directory owner.
       */
      files: string[];
    };
