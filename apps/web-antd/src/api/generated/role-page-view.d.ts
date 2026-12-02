// Generated from the Rust management role page contract.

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
 * The `data` payload of a successful role page response.
 */
export interface RolePageView {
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
  records: RolePageRecord[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One complete role in the role page response.
 */
export interface RolePageRecord {
  /**
   * Original, optional role metadata.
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
   * Role code.
   */
  code: string;
  /**
   * Creation time.
   */
  created_at: null | string;
  /**
   * Role identifier.
   */
  id: number;
  /**
   * Display name.
   */
  name: string;
  /**
   * Configured display order.
   */
  sort: null | number;
  /**
   * Original numeric role status.
   */
  status: number;
  /**
   * Original numeric role type.
   */
  type: number;
  /**
   * Last update time.
   */
  updated_at: null | string;
}
