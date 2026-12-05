// Generated from the Rust management auth-login contract.

/**
 * The session and claims returned by a successful sign-in.
 */
export interface AuthLoginView {
  /**
   * Issued session lifetime in seconds.
   */
  access_token_expire: string;
  /**
   * Optional audience of the issued token.
   */
  aud: null | string[];
  /**
   * Expiration instant as epoch seconds.
   */
  exp: string;
  /**
   * Issuance instant as epoch seconds.
   */
  iat: string;
  /**
   * Credential issuer.
   */
  iss: string;
  /**
   * Original token identifier.
   */
  jti: string;
  /**
   * Whether the session is restricted to changing the initial credential.
   */
  must_change_password: boolean;
  /**
   * Earliest admission instant as epoch seconds.
   */
  nbf: string;
  /**
   * Credential subject.
   */
  sub: string;
  /**
   * Access token returned only by the private sign-in response.
   */
  token: string;
  /**
   * Account identifier as decimal text.
   */
  user_id: string;
  /**
   * Account name.
   */
  username: string;
}
