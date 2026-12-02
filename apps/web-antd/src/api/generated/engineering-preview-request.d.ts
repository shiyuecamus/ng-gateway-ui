// Generated from the Rust management engineering-preview contract.

/**
 * The requested window of server declarations in an immutable asset.
 */
export interface EngineeringPreviewRequest {
  /**
   * Explicit bound, or the catalog's default page size.
   */
  limit?: null | number;
  /**
   * Zero-based offset into the retained declaration graph.
   */
  offset?: number;
}
