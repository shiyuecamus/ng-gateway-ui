// Generated from the Rust management auth-ticket contract.

/**
 * Obtain one one-time ticket for the selected stream.
 */
export type AuthTicketRequest =
  | ['metrics' | 'monitor']
  | {
      /**
       * Scope to which the ticket binds.
       */
      endpoint: 'metrics' | 'monitor';
    };
