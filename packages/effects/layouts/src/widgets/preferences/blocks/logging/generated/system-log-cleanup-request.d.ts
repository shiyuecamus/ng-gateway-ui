// Generated from the Rust management system-log-cleanup contract.

/**
 * Request a cleanup according to the installed settings.
 */
export type SystemLogCleanupRequest =
  | [boolean]
  | never[]
  | {
      /**
       * List the cleanup plan without removing files when true.
       */
      dry_run?: boolean;
    };
