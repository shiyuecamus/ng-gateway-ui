// Generated from the Rust management engineering-publication contract.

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

/**
 * Complete reviewed proposal and its immutable preview identity.
 */
export interface EngineeringPublicationView {
  /**
   * Documentary declarations reviewed for an MMS association.
   */
  contract: IedContract | null;
  /**
   * Current desired/applied state when reviewing a replacement.
   */
  current_configuration: ChannelConfigurationView | null;
  /**
   * Retained device IDs in proposal order, absent for new devices.
   */
  device_ids: (null | number)[];
  mapping: PublicationMappingView;
  /**
   * Retained point IDs in proposal order, absent for new points.
   */
  point_ids: (null | number)[];
  /**
   * Identity binding the proposal, target revision, and loaded executable.
   */
  preview_digest: string;
  /**
   * Existing entities that the replacement would remove.
   */
  removed: RemovedEntityView[];
}
/**
 * One association's complete declaration set; empty parts means unknown, never Ed1.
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
 * Channel configuration apply state and lossless revision identifiers.
 */
export interface ChannelConfigurationView {
  /**
   * Most recently applied revision, when present.
   */
  applied_revision: null | string;
  /**
   * Owning channel identifier.
   */
  channel_id: number;
  /**
   * Desired revision as lossless decimal text.
   */
  desired_revision: string;
  /**
   * Failure summary for the desired revision, when present.
   */
  last_error: null | string;
  /**
   * Application state for the desired revision.
   */
  state:
    | 'activating'
    | 'active'
    | 'blocked'
    | 'confirming'
    | 'disabled'
    | 'failed'
    | 'pending';
  /**
   * UTC time of the last configuration state update.
   */
  updated_at: string;
}
/**
 * Complete native mapping and source identities.
 */
export interface PublicationMappingView {
  /**
   * Reviewed protocol acquisition.
   */
  acquisition:
    | {
        access_point: null | string;
        protocol: 'mms';
        reports: MappedReportView[];
        server: number;
      }
    | {
        device_names: string[];
        protocol: 'goose';
        sources: MappedSourceView[];
      };
  /**
   * Device proposals in allocation order.
   */
  devices: MappedDeviceView[];
  /**
   * Digest of the primary original source.
   */
  digest: string;
  /**
   * Point proposals in allocation order.
   */
  points: MappedPointView[];
}
/**
 * Report reference and ordered native selectors compiled into the driver schema.
 */
export interface MappedReportView {
  conf_rev: number;
  data_set: JsonValue;
  kind: string;
  members: JsonValue[];
  points: ReportPointMapping[];
  rcb: JsonValue;
  report_id: string;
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
 * Compiled sources retain the exact historical declaration and its dependencies.
 */
export interface MappedSourceView {
  declarations: CapturedDeclarationsView;
  dependencies: NativeDigest[];
  source: Source;
}
/**
 * Digest-bound declaration snapshot recovered from the captured observation.
 */
export interface CapturedDeclarationsView {
  contract: IedContract;
  snapshot_digest: NativeDigest;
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
 * Existing protocol domain corresponding to one proposed device ordinal.
 */
export interface MappedDeviceView {
  /**
   * Declared instance where established by the original source.
   */
  declared_instance: null | string;
  /**
   * Complete effective protocol domain.
   */
  domain: string;
}
/**
 * Compiled point proposal with its original driver-owned payload.
 */
export interface MappedPointView {
  /**
   * Reviewed point access mode.
   */
  access_mode: number;
  /**
   * Exact compiled Gateway scalar type.
   */
  data_type: number;
  /**
   * Index of the proposed device.
   */
  device_index: number;
  /**
   * Native payload validated by the installed driver.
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
   * Reviewed key within the proposed device.
   */
  key: string;
  /**
   * Reviewed display name.
   */
  name: string;
  /**
   * Attribute or telemetry category.
   */
  type: 0 | 1;
  /**
   * Operator label for the unit, if present.
   */
  unit: null | string;
}
/**
 * Existing topology identity scheduled for removal by a complete replacement.
 */
export interface RemovedEntityView {
  /**
   * Persisted entity ID.
   */
  id: number;
  /**
   * Existing entity class.
   */
  kind: string;
  /**
   * Current display name.
   */
  name: string;
}
