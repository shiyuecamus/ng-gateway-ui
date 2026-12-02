// Generated from the Rust management engineering-capture contract.

/**
 * Immutable asset metadata returned consistently by ingestion, capture and reads.
 */
export interface EngineeringCaptureView {
  /**
   * UTC commit time recorded by the catalog.
   */
  created_at: string;
  /**
   * Original-byte SHA-256 identity.
   */
  digest: string;
  /**
   * Principal recorded by the authenticated host.
   */
  imported_by: string;
  /**
   * Exact original byte length.
   */
  size_bytes: string;
  /**
   * Original classification and provenance.
   */
  source:
    | {
        /**
         * Association generation fenced by the capture owner.
         */
        association_epoch: string;
        /**
         * Exact capture identity assigned by the host.
         */
        capture_id: string;
        /**
         * Channel whose live association supplied the observations.
         */
        channel_id: number;
        /**
         * Time when observation completed.
         */
        completed_at: string;
        /**
         * Configuration generation fenced by the capture owner.
         */
        configuration_epoch: string;
        /**
         * Installed revision used by the capture.
         */
        configuration_revision: string;
        /**
         * Captured documentary association and identity.
         */
        declarations:
          | {
              kind: 'published';
              /**
               * SHA-256 identity of the exact snapshot bytes.
               */
              snapshot_digest: string;
            }
          | {
              kind: 'unrecorded';
            };
        kind: 'mms';
        /**
         * Time when observation started.
         */
        started_at: string;
      }
    | {
        /**
         * Original document encoding.
         */
        encoding: 'utf8' | 'utf16_be' | 'utf16_le';
        /**
         * Role and namespace evidence.
         */
        identity:
          | {
              /**
               * Declared applicability date.
               */
              date: string;
              role: 'applicability';
              /**
               * Declared applicability version.
               */
              version: number;
            }
          | {
              /**
               * Declared namespace identifier.
               */
              namespace: string;
              /**
               * Declared namespace purpose when the schema supplies one.
               */
              namespace_type: null | string;
              /**
               * Declared publication stage.
               */
              publication_stage: string;
              /**
               * Declared namespace release.
               */
              release: number;
              /**
               * Declared namespace revision.
               */
              revision: string;
              role: 'data';
              /**
               * Declared namespace version.
               */
              version: number;
            }
          | {
              /**
               * Declared namespace identifier.
               */
              namespace: string;
              /**
               * Declared publication stage.
               */
              publication_stage: string;
              /**
               * Declared namespace release.
               */
              release: number;
              /**
               * Declared namespace revision.
               */
              revision: string;
              role: 'service';
              /**
               * Declared namespace version.
               */
              version: number;
            };
        kind: 'nsd';
        /**
         * Validating schema revision.
         */
        schema: string;
      }
    | {
        /**
         * Original document encoding.
         */
        encoding: 'utf8' | 'utf16_be' | 'utf16_le';
        kind: 'scl';
        /**
         * Validating schema profile.
         */
        profile: string;
      }
    | {
        kind: 'document';
      };
}
