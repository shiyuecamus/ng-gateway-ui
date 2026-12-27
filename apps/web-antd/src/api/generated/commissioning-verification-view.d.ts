// Generated from the Rust management commissioning-verification contract.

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
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * A bounded keyset page over durable observations.
 */
export interface CommissioningVerificationView {
  /**
   * Destinations as registered for the window.
   */
  applications: number[];
  /**
   * Exclusive continuation, absent on the final page.
   */
  next: null | number;
  /**
   * Ordered point membership.
   */
  rows: VerificationMember[];
  summary: VerificationSummary;
}
/**
 * A declared point appears even when no usable sample has been obtained.
 */
export interface VerificationMember {
  /**
   * Device at the time of publication.
   */
  device_id: number;
  /**
   * Original production observation.
   */
  first: JsonValue | null;
  /**
   * Whether the initial observation itself was good.
   */
  first_qualified: boolean;
  /**
   * Original business key.
   */
  key: string;
  /**
   * Select an individual application for the remainder.
   */
  more_outputs: boolean;
  /**
   * Actual private output receipts, if present.
   */
  outputs: DeliveryView[];
  /**
   * Historical point identifier.
   */
  point_id: number;
  /**
   * The sealed engineering source, or null for a direct edit.
   */
  source: null | SourceLocation;
  /**
   * First good observation after a non-qualified first sample.
   */
  subsequent_qualified: JsonValue | null;
}
/**
 * A concrete path at one terminal native delivery boundary.
 */
export interface DeliveryView {
  /**
   * Original application identity.
   */
  app_id: number;
  /**
   * The serialized output field or local address.
   */
  field: string;
  /**
   * Evidence category, distinct from the transport status.
   */
  kind: 'conflict' | 'delivery' | 'gap' | 'observed';
  /**
   * Time the original receipt passed its generation fence.
   */
  observed_ms: string;
  /**
   * Private payload identity, position, generation and destination coordinates.
   */
  original:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
}
/**
 * Immutable source location, independent of the review position.
 */
export interface SourceLocation {
  ordinal: number;
  source_id: string;
}
/**
 * Counts from the same database snapshot.
 */
export interface VerificationSummary {
  /**
   * Only a successful activation can prove commissioning.
   */
  activated: boolean;
  /**
   * Monotonic activation attempt.
   */
  attempt: string;
  /**
   * Host execution that received the observations.
   */
  boot_id: string;
  /**
   * Published change.
   */
  change_id: string;
  /**
   * Activated channel.
   */
  channel_id: number;
  /**
   * Absolute end of passive admission.
   */
  deadline_ms: string;
  /**
   * Actual eligible point count.
   */
  expected: number;
  /**
   * Local drainage completion.
   */
  finished_ms: DecimalU64 | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  gaps: string;
  /**
   * Distinct retained observations.
   */
  observed: number;
  /**
   * Previous immutable run for this change.
   */
  predecessor: null | string;
  /**
   * Qualified current observations.
   */
  qualified: number;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  revision: string;
  /**
   * Immutable verification identity.
   */
  run_id: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  started_ms: string;
  /**
   * Window state independent of activation and transport.
   */
  state: 'active' | 'complete' | 'interrupted' | 'partial';
}
