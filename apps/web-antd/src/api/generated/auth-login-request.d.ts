// Generated from the Rust management auth-login contract.

/**
 * Credentials and stable retry identity for a sign-in attempt.
 */
export type AuthLoginRequest =
  | [string, null | string, null | string]
  | {
      /**
       * Credential submitted for the original authority to validate.
       */
      password?: null | string;
      /**
       * Stable login intent across lost responses.
       */
      request_id: string;
      /**
       * Username submitted for the original authority to validate.
       */
      username?: null | string;
    };
