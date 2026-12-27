// Generated from the Rust management commissioning-operation contract.

/**
 * The latest host task progress; polling does not issue native commands.
 */
export interface CommissioningOperationView {
  /**
   * The task established a session and successfully received a directory.
   */
  browsed: boolean;
  /**
   * Bounded operator diagnostic or operation stage.
   */
  detail: null | string;
  /**
   * May explicitly browse the native model.
   */
  directory: boolean;
  /**
   * Bound draft.
   */
  draft_id: string;
  /**
   * Current draft revision after any source publication.
   */
  draft_rev: string;
  /**
   * Retained rows in the last active source.
   */
  entries: number;
  /**
   * Fixed deadline in Unix milliseconds.
   */
  expires_ms: string;
  /**
   * Observed loss count.
   */
  gaps: number;
  /**
   * Actual acquired generation.
   */
  generation: null | string;
  /**
   * May explicitly request a station interrogation.
   */
  interrogation: boolean;
  /**
   * Can acquire a complete MMS model of the selected domains.
   */
  mms: boolean;
  /**
   * Current lifecycle.
   */
  phase: string;
  /**
   * Stable, operator-safe protocol failure identifier.
   */
  problem: null | string;
  /**
   * May explicitly list offered endpoints.
   */
  services: boolean;
  /**
   * Most recently sealed local source.
   */
  source_id: null | string;
  /**
   * Unique session-bound job.
   */
  task_id: string;
}
