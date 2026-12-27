// Generated from the Rust management engineering-worksheet contract.

/**
 * The role is attached by the operator, not inferred from arbitrary document bytes.
 */
export type DocumentRole =
  | 'mics'
  | 'pics'
  | 'pixit'
  | 'standardReference'
  | 'tics'
  | 'vendorDocumentation';
export type NativeDigest = string;
/**
 * A scalar read, parameter write, or governed control, each with its own exact input.
 */
export type MappingPurpose =
  | {
      kind: 'control';
      policy: ControlPolicy;
      target: FieldTarget;
    }
  | {
      kind: 'parameter_write';
      target: FieldTarget;
    }
  | {
      kind: 'read';
      quality: FieldTarget | null;
      source_time: FieldTarget | null;
      value: FieldTarget;
    }
  | {
      kind: 'read_write';
      quality: FieldTarget | null;
      source_time: FieldTarget | null;
      value: FieldTarget;
      write: FieldTarget;
    };
/**
 * An independent operator choice for select-before-operate control.
 */
export type SelectionClass = 'operate_many' | 'operate_once';
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * The requested reservation mechanism, preserving absence versus a timed BR.
 */
export type ReportReservation =
  | {
      kind: 'br_implicit_no_reservation_field';
    }
  | {
      kind: 'br_timed';
      seconds: number;
    }
  | {
      kind: 'ur_unreserved';
    };
/**
 * One exact path axis, independently of any display text.
 */
export type Step = number | string;
/**
 * Original mapping profile facts are independent of native capability and source edition.
 */
export type MappingPrimitive = 'octet6' | 'octet16';
/**
 * Untagged and tagged VID zero are distinct configurations.
 */
export type Tag =
  | {
      identifier: number;
      kind: 'tagged';
      priority: number;
    }
  | {
      kind: 'untagged';
    };
/**
 * One independently established fixed observation domain.
 */
export type TrafficDomain = 'normal' | 'simulated';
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
 * Normalized worksheet content. Neither a reviewed preview nor executable activation authority.
 */
export interface EngineeringWorksheetView {
  /**
   * All editable point, report, GOOSE and declaration selections.
   */
  acquisition:
    | {
        contract: IedContract;
        mapping: MmsMappingRequest;
        protocol: 'mms';
      }
    | {
        mapping: GooseMappingRequest;
        protocol: 'goose';
      };
  /**
   * Exact source selected by the operator.
   */
  asset_digest: string;
  channel: DraftChannelView;
}
/**
 * Exact documentary declarations for the selected association.
 */
export interface IedContract {
  /**
   * Immutable source references and operator-supplied documentary roles.
   */
  documents: DocumentReference[];
  /**
   * Exact LD bindings owned by the published association.
   */
  domains: string[];
  /**
   * Optional declared firmware identifier, not an observed identity proof.
   */
  firmware: null | string;
  /**
   * Optional declared manufacturer; absent is explicitly unknown.
   */
  manufacturer: null | string;
  /**
   * Optional declared device model.
   */
  model: null | string;
  /**
   * Independently declared parts; no global edition field exists.
   */
  parts: PartDeclaration[];
  /**
   * Explicit documentary substitution statements; an empty list means unknown support.
   */
  substitution: SubstitutionDeclaration[];
}
/**
 * A declaration cites an existing immutable asset without changing its source role.
 */
export interface DocumentReference {
  /**
   * Original-byte SHA-256 identifier.
   */
  digest: string;
  /**
   * Operator label, never used as a filesystem path.
   */
  label: string;
  /**
   * Optional bounded page/clause locator; it is not machine verification.
   */
  locator: null | string;
  /**
   * Explicit documentary purpose within this IED contract.
   */
  roles: DocumentRole[];
}
/**
 * Vendor-declared applicability remains separate from observations and field validation.
 */
export interface PartDeclaration {
  edition: Edition;
  /**
   * The exact IEC 61850 part owning this declaration.
   */
  part:
    | 'acsi72'
    | 'dataClasses73'
    | 'logicalNodes74'
    | 'mapping81'
    | 'scl6'
    | 'semantics71';
  /**
   * Exact cited publication identification.
   */
  publication: string;
  /**
   * References into this contract's document list, by source digest.
   */
  sources: NativeDigest[];
}
/**
 * Declared edition/amendment, with no implied capability authorization.
 */
export interface Edition {
  /**
   * Amendment coordinate, independent of a schema release.
   */
  amendment: number;
  /**
   * Positive standard edition number.
   */
  major: number;
}
/**
 * Substitution presence can use only an exact cited PICS original and object scope.
 */
export interface SubstitutionDeclaration {
  /**
   * Bounded original clause/page/table locator supporting this particular assertion.
   */
  locator: string;
  /**
   * Exact objects to which the cited assertion applies; no wildcard scope exists.
   */
  objects: ObjectScope[];
  /**
   * Exact same-contract PICS original digest, retained through association capture.
   */
  source: string;
  /**
   * Object-specific support statement; it is not a client-supplied certification flag.
   */
  support: 'supported' | 'unsupported';
}
/**
 * A PICS statement refers to an exact declared or explicitly indexed object scope.
 */
export interface ObjectScope {
  /**
   * Exact captured MMS logical-device domain.
   */
  domain: string;
  /**
   * Exact LN instance within that domain.
   */
  logicalNode: string;
  /**
   * Complete DO/SDO path, excluding the primitive service attributes.
   */
  path: ObjectComponent[];
}
/**
 * One exact DO/SDO component preserves anonymous array indices without path aliases.
 */
export interface ObjectComponent {
  /**
   * Empty selects the whole declaration; supplied indices select exact anonymous axes.
   *
   * @maxItems 64
   */
  indices: number[];
  /**
   * Exact original object name; dots or dollar signs are not interpreted as separators.
   */
  name: string;
}
/**
 * Complete MMS mapping request.
 */
export interface MmsMappingRequest {
  access_point: null | string;
  points: PointMapping[];
  reports: ReportMapping[];
  server: number;
}
/**
 * One complete reviewed scalar mapping.
 */
export interface PointMapping {
  key: string;
  name: string;
  purpose: MappingPurpose;
  type: 0 | 1;
  unit: null | string;
}
/**
 * Exact location of a native IEC field.
 */
export interface FieldTarget {
  domain: string;
  functional_constraint: null | string;
  logical_node: string;
  path: BrowseComponent[];
}
/**
 * One native component with ordered array indices.
 */
export interface BrowseComponent {
  /**
   * Outer-to-inner indices for the selected array prefix.
   *
   * @maxItems 64
   */
  indices: number[];
  /**
   * Exact declaration name.
   */
  name: string;
}
/**
 * Explicit CO policy and exact wide timeouts.
 */
export interface ControlPolicy {
  expected_control_model: number;
  interlocking_check: boolean;
  origin_category: number;
  origin_identifier_hex: string;
  sbo_class: null | SelectionClass;
  selection_timeout_ms: DecimalU64 | null;
  synchronism_check: boolean;
  termination_timeout_ms: DecimalU64 | null;
  test: boolean;
}
/**
 * Explicit RCB owner, live identity expectation and ordered points.
 */
export interface ReportMapping {
  domain: string;
  logical_node: string;
  points: ReportPointMapping[];
  report_id: string;
  report_name: string;
  reservation: ReportReservation;
}
/**
 * Ordered member assignments for one proposal point.
 */
export interface ReportPointMapping {
  point_index: number;
  quality_member: null | number;
  time_member: null | number;
  value_member: number;
}
/**
 * Complete GOOSE mapping request.
 */
export interface GooseMappingRequest {
  devices: Device[];
  points: Point[];
  sources: Source[];
}
/**
 * Gateway display identity of a selected protocol domain.
 */
export interface Device {
  domain: string;
  name: string;
}
/**
 * Point selection and independent quality and time evidence.
 */
export interface Point {
  key: string;
  name: string;
  quality: Field | null;
  source_index: number;
  source_time: Field | null;
  type: 0 | 1;
  unit: null | string;
  value: Field;
}
/**
 * Bound scalar field within one ordered native source member.
 */
export interface Field {
  member_index: number;
  path: Step[];
}
/**
 * Reviewed subscriber policy and exact native source selection.
 */
export interface Source {
  expiry_offset_ms: number;
  id: string;
  max_tal_ms: number;
  /**
   * @minItems 6
   * @maxItems 6
   */
  publisher: [number, number, number, number, number, number];
  recovery_confirmations: number;
  selection: SourceSelection;
  tag: Tag;
  tal_multiplier: number;
  traffic_domain: TrafficDomain;
}
/**
 * Exact declaration/observation and network selections; no first-match defaults exist.
 */
export interface SourceSelection {
  /**
   * Selected declared access point, including a resolved ServerAt relationship.
   */
  accessPoint: string;
  /**
   * Exact GSEControl name in this domain's LLN0.
   */
  control: string;
  declaration: AssetSelection;
  /**
   * Actual effective MMS domain, never an inferred IED/LD concatenation.
   */
  domain: string;
  namespaces: NamespaceBasis;
  observation: AssetSelection1;
  /**
   * Selected subnetwork containing this exact control's GSE entry.
   */
  subnetwork: string;
}
/**
 * Immutable SCL graph and its explicit server ordinal.
 */
export interface AssetSelection {
  digest: NativeDigest;
  server: number;
}
/**
 * Explicit namespace basis is required on the wire; no legacy/default request shape remains.
 */
export interface NamespaceBasis {
  /**
   * Exact immutable data namespace originals; no latest-release or role sniffing exists.
   */
  data: NativeDigest[];
  /**
   * Independently selected inspected presence publication; omission is never defaulted.
   */
  presenceRules: 'iec71Amendment2020' | 'tr9010Edition1';
  /**
   * Explicit inspected declaration rules; this is separate from every device publication edition.
   */
  rules: 'iec71Edition2';
  /**
   * Exact service/applicability/data combinations, never all available service candidates.
   */
  services: NamespaceService[];
}
/**
 * One explicitly selected service mapping retains its own original applicability file.
 */
export interface NamespaceService {
  /**
   * Actual immutable ApplicableServiceNS original digest.
   */
  applicability: string;
  /**
   * Exact selected data original whose import chain supplies ACSI definitions.
   */
  data: string;
  /**
   * Explicit mapping representations, not inferred from a SCL bType or namespace filename.
   */
  primitives: MappingPrimitive[];
  /**
   * Actual immutable ServiceNS original digest.
   */
  service: string;
}
/**
 * Host-captured MMS graph and its explicit server ordinal.
 */
export interface AssetSelection1 {
  digest: NativeDigest;
  server: number;
}
/**
 * Previously reviewed non-secret driver settings.
 */
export interface DraftChannelView {
  /**
   * Active or passive acquisition.
   */
  collection_type: number;
  connection_policy: ChannelConnectionPolicyView;
  /**
   * Driver-specific public settings.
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
   * Selected driver.
   */
  driver_id: number;
  /**
   * Channel name.
   */
  name: string;
  /**
   * Requested polling period.
   */
  period: null | number;
  /**
   * Change-only or always.
   */
  report_type: number;
  /**
   * Intended initial state.
   */
  status: number;
}
/**
 * Connection policy.
 */
export interface ChannelConnectionPolicyView {
  backoff: RetryPolicyView;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  connect_timeout_ms: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  read_timeout_ms: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  write_timeout_ms: string;
}
/**
 * Configured reconnect retry policy.
 */
export interface RetryPolicyView {
  /**
   * Initial retry interval in milliseconds.
   */
  initial_interval_ms: string;
  /**
   * Configured retry limit when one exists.
   */
  max_attempts: null | number;
  /**
   * Optional duration cap for the retry loop.
   */
  max_elapsed_time_ms: DecimalU64 | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  max_interval_ms: string;
  /**
   * Rate of interval growth after a retry.
   */
  multiplier: number;
  /**
   * Configured fractional retry jitter.
   */
  randomization_factor: number;
}
