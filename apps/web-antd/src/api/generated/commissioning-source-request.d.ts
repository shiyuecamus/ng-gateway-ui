// Generated from the Rust management commissioning-source contract.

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
 * Exactly one local source, without authority to submit an observed value.
 */
export interface CommissioningSourceRequest {
  /**
   * Digest of an existing SCL or MMS asset.
   */
  asset_digest?: null | string;
  /**
   * Original draft revision.
   */
  expected_draft_rev: string;
  /**
   * Visible provenance, kept separately from the content identity.
   */
  label: string;
  /**
   * Explicitly entered declarations.
   */
  manual?: ManualPoint[] | null;
  /**
   * The exact quoted JSON string is retained until the admitted CPU worker decodes it.
   */
  project?: null | string;
}
/**
 * One offline engineering declaration. It cannot supply a current observation.
 */
export interface ManualPoint {
  /**
   * Read, write, or read and write capability. Defaults to read.
   */
  access_mode?: null | number;
  /**
   * Declared type, validated by the installed driver before publication.
   */
  data_type: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
  /**
   * Native device identity when known.
   */
  device?: null | string;
  /**
   * Native address and conversion parameters.
   */
  driver_config:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Proposed persistent business key.
   */
  key: string;
  /**
   * Human-facing name.
   */
  name: string;
  /**
   * Unit of the measurement.
   */
  unit?: null | string;
}
