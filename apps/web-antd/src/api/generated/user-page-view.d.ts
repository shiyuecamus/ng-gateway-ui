// Generated from the Rust management user page contract.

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
 * The `data` payload of a successful user page response.
 */
export interface UserPageView {
  /**
   * One-based selected page.
   */
  page: number;
  /**
   * Selected page size.
   */
  page_size: number;
  /**
   * Total pages at the selected size.
   */
  pages: number;
  /**
   * Complete rows in the selected window.
   */
  records: UserPageRecord[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One user in the management list.
 */
export interface UserPageRecord {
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
   * Display name.
   */
  nickname: string;
  /**
   * Optional phone number.
   */
  phone: null | string;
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
