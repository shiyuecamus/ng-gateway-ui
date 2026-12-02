// Generated from the Rust management engineering-publish contract.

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
 * A commit acknowledgement records the actual result of activation.
 */
export interface EngineeringPublishView {
  configuration: ChannelConfigurationView;
  /**
   * Exact documentary declarations committed for an MMS association.
   */
  contract: IedContract | null;
  publication: ChannelPublicationView;
}
/**
 * Desired and applied revisions, including a failed activation when applicable.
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
  state: 'activating' | 'active' | 'disabled' | 'failed' | 'pending';
  /**
   * UTC time of the last configuration state update.
   */
  updated_at: string;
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
 * Immutable committed publication provenance.
 */
export interface ChannelPublicationView {
  /**
   * Revision the publication replaced, when present.
   */
  base_revision: null | string;
  /**
   * Owning channel identifier.
   */
  channel_id: number;
  /**
   * UTC time when publication committed.
   */
  created_at: string;
  /**
   * Desired revision as lossless decimal text.
   */
  desired_revision: string;
  /**
   * Identity of the reviewed preview bytes.
   */
  preview_digest: string;
  /**
   * Actor that committed the publication.
   */
  published_by: string;
  /**
   * Identity of the original source bytes.
   */
  source_digest: string;
}
