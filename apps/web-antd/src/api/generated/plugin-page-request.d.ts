// Generated from the Rust management plugin page contract.

/**
 * CPU architecture declared by a native artifact.
 */
export type OsArch = 0 | 1 | 2 | 3;
/**
 * Operating system declared by a native artifact.
 */
export type OsType = 0 | 1 | 2 | 3;
/**
 * How the catalog obtained a native artifact.
 */
export type SourceType = 0 | 1;

/**
 * A decoded plugin page query. Omitted page fields select the shared defaults.
 */
export interface PluginPageRequest {
  /**
   * Artifact display name substring filter.
   */
  name?: null | string;
  /**
   * Exact artifact CPU architecture filter.
   */
  os_arch?: null | OsArch;
  /**
   * Exact artifact operating system filter.
   */
  os_type?: null | OsType;
  /**
   * One-based page number expressed in the query string.
   */
  page?: null | string;
  /**
   * Maximum number of rows expressed in the query string.
   */
  page_size?: null | string;
  /**
   * Artifact type substring filter.
   */
  plugin_type?: null | string;
  /**
   * Exact SDK version filter.
   */
  sdk_version?: null | string;
  /**
   * Exact artifact source filter.
   */
  source?: null | SourceType;
  /**
   * Exact artifact version filter.
   */
  version?: null | string;
}
