// Generated from the Rust management commissioning-start contract.

/**
 * Start one explicitly requested acquisition under an installed deployment policy.
 */
export interface CommissioningStartRequest {
  /**
   * Optional native sub-scope for a passive observer.
   */
  device?: null | string;
  /**
   * Finite observation or connection lease.
   */
  duration_secs: number;
  /**
   * A single literal lab endpoint including its port.
   */
  endpoint?: null | string;
  /**
   * Exact frozen draft version.
   */
  expected_draft_rev: string;
  /**
   * Choose existing traffic or a separately authorized lab endpoint.
   */
  mode: 'connect' | 'observe';
}
