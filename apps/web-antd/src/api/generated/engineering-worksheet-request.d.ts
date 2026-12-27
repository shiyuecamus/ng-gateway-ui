// Generated from the Rust management engineering-worksheet contract.

/**
 * Origin selection for the worksheet belonging to a versioned draft path.
 */
export interface EngineeringWorksheetRequest {
  /**
   * No automatic fallback between a staged and an installed selection.
   */
  origin: 'draft' | 'installed';
}
