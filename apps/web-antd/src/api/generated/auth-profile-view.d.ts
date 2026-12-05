// Generated from the Rust management auth-profile contract.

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
 * Current identity, assigned roles and first-login restriction.
 */
export interface AuthProfileView {
  /**
   * Original, optional user metadata.
   */
  additional_info:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Optional avatar reference.
   */
  avatar: null | string;
  /**
   * Creation time.
   */
  created_at: null | string;
  /**
   * Optional email address.
   */
  email: null | string;
  /**
   * User identifier.
   */
  id: number;
  /**
   * Whether a password change is still required.
   */
  must_change_password: boolean;
  /**
   * Display name.
   */
  nickname: string;
  /**
   * Optional phone number.
   */
  phone: null | string;
  /**
   * Roles read for this identity.
   */
  roles: AuthProfileRole[];
  /**
   * Original numeric user status.
   */
  status: number;
  /**
   * Last update time.
   */
  updated_at: null | string;
  /**
   * Sign-in name.
   */
  username: string;
}
/**
 * A role assigned to the authenticated user.
 */
export interface AuthProfileRole {
  /**
   * Role code used by application permissions.
   */
  code: string;
  /**
   * Role identifier.
   */
  id: number;
}
