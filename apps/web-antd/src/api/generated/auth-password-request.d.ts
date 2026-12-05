// Generated from the Rust management auth-password contract.

/**
 * Change the current account's password with its prior credential.
 */
export type AuthPasswordRequest =
  | [string, string]
  | {
      /**
       * Replacement chosen by the account owner.
       */
      new_password: string;
      /**
       * Current password.
       */
      old_password: string;
    };
