// Generated from the Rust management driver page contract.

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
 * The `data` payload of a successful driver page response.
 */
export interface DriverPageView {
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
  records: DriverPageRecord[];
  /**
   * Total matching rows, encoded as an unsigned decimal string.
   */
  total: string;
}
/**
 * One complete driver artifact in the management list.
 */
export interface DriverPageRecord {
  /**
   * Exact ABI boot contract.
   */
  boot_contract: string;
  /**
   * Artifact checksum.
   */
  checksum: string;
  /**
   * Creation time.
   */
  created_at: null | string;
  /**
   * Optional artifact description.
   */
  description: null | string;
  /**
   * Exact artifact type identifier.
   */
  driver_type: string;
  /**
   * Artifact identifier.
   */
  id: number;
  /**
   * Original artifact metadata.
   */
  metadata:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Artifact display name.
   */
  name: string;
  /**
   * Original numeric architecture.
   */
  os_arch: 0 | 1 | 2 | 3;
  /**
   * Original numeric operating system.
   */
  os_type: 0 | 1 | 2 | 3;
  /**
   * Catalog location of the artifact.
   */
  path: string;
  /**
   * SDK version recorded at installation.
   */
  sdk_version: string;
  /**
   * Persisted size in bytes, encoded as a signed decimal string.
   */
  size: string;
  /**
   * Original numeric artifact source.
   */
  source: 0 | 1;
  /**
   * Last update time.
   */
  updated_at: null | string;
  /**
   * Artifact version.
   */
  version: string;
}
