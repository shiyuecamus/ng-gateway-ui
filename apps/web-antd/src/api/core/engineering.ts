import type { RequestResponse } from '@vben/request';

import type { MmsAlternateAccess, MmsName } from './capability';

import type { EngineeringBrowseRequest } from '#/api/generated/engineering-browse-request';
import type { EngineeringBrowseView } from '#/api/generated/engineering-browse-view';
import type { EngineeringCaptureRequest } from '#/api/generated/engineering-capture-request';
import type { EngineeringCaptureView } from '#/api/generated/engineering-capture-view';
import type { EngineeringCommitRequest } from '#/api/generated/engineering-commit-request';
import type { EngineeringCommitView } from '#/api/generated/engineering-commit-view';
import type { EngineeringCompareRequest } from '#/api/generated/engineering-compare-request';
import type { EngineeringCompareView } from '#/api/generated/engineering-compare-view';
import type { EngineeringContractRequest } from '#/api/generated/engineering-contract-request';
import type { EngineeringContractView } from '#/api/generated/engineering-contract-view';
import type { EngineeringPreviewRequest } from '#/api/generated/engineering-preview-request';
import type { EngineeringPreviewView } from '#/api/generated/engineering-preview-view';
import type {
  BrowseComponent,
  ControlPolicy,
  EngineeringPublicationRequest,
  Field as GooseField,
  Point as GoosePoint,
  Source as GooseSource,
  FieldTarget as MappingField,
  PointMapping as WirePoint,
  MappingPurpose as WirePurpose,
  ReportMapping as WireReport,
} from '#/api/generated/engineering-publication-request';
import type { EngineeringPublicationView } from '#/api/generated/engineering-publication-view';
import type { EngineeringPublishRequest } from '#/api/generated/engineering-publish-request';
import type {
  IedContract as DocumentContract,
  EngineeringPublishView,
} from '#/api/generated/engineering-publish-view';

import { requestClient } from '#/api/request';

/** Native XML profile and protocol edition are independent evidence. */
export interface EngineeringStatus {
  storeAvailable: boolean;
  documentImportAvailable: boolean;
  sclImportAvailable: boolean;
  nsdImportAvailable: boolean;
  mmsCaptureAvailable: boolean;
  gooseSourcePlanAvailable: boolean;
  unavailableReason: null | string;
  maxInputBytes: number;
  maxJobs: number;
  maxPageNodes: number;
  maxBrowseBytes: number;
  maxMappingPoints: number;
  maxMappingBytes: number;
  maxSourceBytes: number;
  maxSourceWork: number;
}

export type NsdIdentity =
  | { date: string; role: 'applicability'; version: number }
  | {
      namespace: string;
      namespaceType:
        | 'basic'
        | 'domain'
        | 'private'
        | 'product'
        | 'transitional'
        | null;
      publicationStage: string;
      release: number;
      revision: string;
      role: 'data';
      version: number;
    }
  | {
      namespace: string;
      publicationStage: string;
      release: number;
      revision: string;
      role: 'service';
      version: number;
    };

export type NsdRole = NsdIdentity['role'];

interface EngineeringSourceEvidence {
  digest: string;
  sizeBytes: number;
  source:
    | {
        associationEpoch: string;
        captureId: string;
        channelId: number;
        completedAt: string;
        configurationEpoch: string;
        configurationRevision: string;
        declarations: CapturedDeclarationProvenance;
        kind: 'mms';
        startedAt: string;
      }
    | {
        encoding: 'utf8';
        identity: NsdIdentity;
        kind: 'nsd';
        schema: '2016' | '2017B5' | '2017B6';
      }
    | {
        encoding: 'utf8' | 'utf16Be' | 'utf16Le';
        kind: 'scl';
        profile: string;
      }
    | { kind: 'document' };
  importedBy: string;
  createdAt: string;
}

export type AssetInfo = EngineeringCommitView;
export type AssetPreview = EngineeringPreviewView;
export type ServerPreview = AssetPreview['servers'][number];

export type BrowsePage = EngineeringBrowseView;
export type BrowseRequest = EngineeringBrowseRequest;
export type BrowseLocation = BrowsePage['location'];
export type BrowseNode = BrowsePage['nodes'][number];
export type BrowseDeclaration = BrowseNode['declaration'];
export type BrowseDimension = Extract<
  BrowseDeclaration,
  { kind: 'data' }
>['array_dimensions'][number];
export type BrowseAlternateAccess = NonNullable<
  Extract<
    BrowseDeclaration,
    { kind: 'data_set_member' }
  >['variable']['alternate_access']
>;

export type DataDeclaration =
  | { cdc: null | string; kind: 'dataObject' }
  | {
      dataType: {
        binaryTimeDate: boolean | null;
        exponentWidthBits: null | number;
        maxLength: null | number;
        name: string;
        origin: 'declared' | 'observed';
        widthBits: null | number;
        wireLength: null | number;
      };
      kind: 'value';
    }
  | { kind: 'enumeration'; typeId: string }
  | { kind: 'structure' };

export interface ArrayDimension {
  count: null | number;
  packed: boolean | null;
  countReference: null | {
    name: string;
    resolution:
      | 'instanceOverride'
      | 'missingValue'
      | 'nonUniformInstances'
      | 'settingGroupDependent'
      | 'templateAndInstance'
      | 'templateDefault';
    valueKind: null | string;
  };
}

export type ComparisonPage = EngineeringCompareView;
export type ComparisonRequest = EngineeringCompareRequest;
export type ComparisonFinding = ComparisonPage['findings'][number];
export type ComparisonStatus = ComparisonFinding['status'];
export type ComparisonReason = ComparisonFinding['reason'];
export type ComparisonEvidence = NonNullable<ComparisonFinding['declaration']>;

/** Exact immutable source selection; preflight is independent of runtime activation. */
export interface GooseSourceRequest {
  namespaces: {
    data: string[];
    presenceRules: 'iec71Amendment2020' | 'tr9010Edition1';
    rules: 'iec71Edition2';
    services: {
      applicability: string;
      data: string;
      primitives: ('octet6' | 'octet16')[];
      service: string;
    }[];
  };
  declaration: { digest: string; server: number };
  observation: { digest: string; server: number };
  domain: string;
  control: string;
  accessPoint: string;
  subnetwork: string;
}

/** Complete compact observed types, preserving every array axis and structure slot. */
export type GooseMemberType =
  | {
      components: { name: null | string; valueType: GooseMemberType }[];
      kind: 'structure';
    }
  | { count: number; element: GooseMemberType; kind: 'array' }
  | {
      kind: 'primitive';
      specification: Extract<DataDeclaration, { kind: 'value' }>['dataType'];
    };

export type NamespaceState =
  | { digest: string; name: string; sourceOffset: number; status: 'definition' }
  | { digest: string; status: 'matched'; value: NamespaceValue }
  | {
      reason:
        | 'missingBase'
        | 'missingDefinition'
        | 'missingOriginal'
        | 'missingType'
        | 'settingGroup'
        | 'unobserved'
        | 'unspecifiedRevision'
        | 'unspecifiedValue';
      status: 'unknown';
      value: NamespaceValue | null;
    };

export interface NamespaceValue {
  lexical: string;
  origin: 'instance' | 'template';
  level: 'cdc' | 'data' | 'logicalDevice' | 'logicalNode';
}

export interface NamespaceAttributeDeclaration {
  resolution:
    | 'absent'
    | 'settingGroupRequired'
    | 'unique'
    | 'unobserved'
    | 'unspecified';
  origin: NamespaceValue['origin'] | null;
  valueKind: null | string;
  values: { lexical: string; settingGroup: null | number }[];
}

export type NamespacePresence =
  | {
      digest: string;
      member: string;
      reason: 'cardinality' | 'forbidden' | 'group' | 'missing' | 'numbering';
      sourceOffset: number;
      status: 'violated';
    }
  | { status: 'satisfied' | 'unknown' };

export interface NamespaceScope {
  controlModel:
    | {
        conflict: boolean;
        observation:
          | { status: 'invalid' | 'readFailure' | 'unestablished' }
          | { status: 'value'; value: string };
        status: 'declared';
        value: string;
      }
    | { status: 'notApplicable' | 'unknown' };
  presence: NamespacePresence;
  substitution:
    | {
        locator: string;
        observedSv: boolean;
        source: string;
        status: 'declared';
        support: 'supported' | 'unsupported';
      }
    | { status: 'unknown' };
  declarations: Record<NamespaceValue['level'], NamespaceAttributeDeclaration>;
  observations: Record<NamespaceValue['level'], NamespaceObservedState>;
  path: { dimensions: ArrayDimension[]; name: string }[];
  position:
    | { boundsKnown: boolean; indices: number[][]; kind: 'instance' }
    | { kind: 'template'; remainingInstances: null | string };
  logicalDevice: NamespaceState;
  logicalNode: NamespaceState;
  data: NamespaceState;
  cdc: NamespaceState;
  conflict: boolean;
  unresolved: boolean;
}

export interface NamespaceObject {
  name: string;
  scopes: NamespaceScope[];
  observations: Record<NamespaceValue['level'], NamespaceObservedState>;
  logicalDevice: NamespaceState;
  logicalNode: NamespaceState;
  data: NamespaceState;
  cdc: NamespaceState;
  conflict: boolean;
  unresolved: boolean;
}

export interface NamespaceObservedState {
  effectiveNamespace: NamespaceEffectiveState;
  namespaceReference:
    | { digest: string; status: 'matched' }
    | { reason: NamespaceObservedConflict; status: 'conflict' }
    | { reason: NamespaceObservedUnknown; status: 'unknown' };
  declarationComparison:
    | { reason: NamespaceComparisonUnknown; status: 'unknown' }
    | { status: 'agreement' | 'conflict' };
  typeEvidence:
    | {
        definition: DataDeclaration;
        dimensions: ArrayDimension[];
        status: 'present';
        structurePacked: boolean | null;
      }
    | {
        status:
          | 'attributeAbsent'
          | 'functionalConstraintAbsent'
          | 'scopeAbsent'
          | 'unobserved';
      };
  readEvidence:
    | { code: string; status: 'failure' }
    | { status: 'success' | 'unobserved' };
  selection: 'concrete' | 'invalid' | 'required' | 'unavailable';
  value: NamespaceReadValue | null;
}

export type NamespaceEffectiveState =
  | {
      digest: string;
      origin:
        | {
            kind: 'definition';
            namespaceDigest: string;
            observedLevel: NamespaceValue['level'];
          }
        | { kind: 'hierarchy' | 'observed'; level: NamespaceValue['level'] };
      status: 'known';
    }
  | { reason: NamespaceEffectiveUnknown; status: 'unknown' }
  | { reason: NamespaceObservedConflict; status: 'conflict' };
export type NamespaceEffectiveUnknown =
  | { kind: 'binding'; reason: NamespaceObservedUnknown }
  | {
      kind:
        | 'cdcDefinitionUnestablished'
        | 'parentUnestablished'
        | 'profileUnestablished';
    };

export type NamespaceObservedUnknown =
  | 'attributeAbsent'
  | 'functionalConstraintAbsent'
  | 'missingOriginal'
  | 'missingValue'
  | 'readFailure'
  | 'readUnobserved'
  | 'scopeAbsent'
  | 'selectionRequired'
  | 'selectionUnavailable'
  | 'typeUnobserved'
  | 'unspecifiedRevision';
export type NamespaceObservedConflict =
  | 'attributeArray'
  | 'namespaceSyntax'
  | 'originalPurpose'
  | 'primitiveRepresentation'
  | 'selectionInvalid'
  | 'valueRepresentation';
export type NamespaceComparisonUnknown =
  | 'actualValueUnproven'
  | 'declarationAbsent'
  | 'declarationUnobserved'
  | 'declarationUnspecified'
  | 'settingGroup';

export type NamespaceReadValue =
  | { hex: string; kind: 'bitString' | 'booleanArray'; unusedBits: number }
  | {
      hex: string;
      kind:
        | 'binary32'
        | 'binary64'
        | 'binaryTime'
        | 'objectIdentifier'
        | 'octetString'
        | 'utcTime';
    }
  | { kind: 'array' | 'structure'; values: NamespaceReadValue[] }
  | { kind: 'boolean'; value: boolean }
  | {
      kind: 'integer' | 'mmsString' | 'unsigned' | 'visibleString';
      value: string;
    };

export interface GooseSourcePlan {
  capturedDeclarations: CapturedDeclarations;
  capturedDomainApplicability: 'declared' | 'notDeclared' | 'unrecorded';
  namespaces: {
    actualTypes: {
      functionalConstraint: string;
      logicalNode: string;
      object: string;
      relationship: {
        checked: number;
        status:
          | 'agreement'
          | 'conflict'
          | 'declaredOnly'
          | 'observedOnly'
          | 'unknown';
        unknown: number;
      };
    }[];
    logicalNodes: {
      conflict: boolean;
      domain: string;
      logicalNode: string;
      objectCount: number;
      objects: NamespaceObject[];
      unresolved: boolean;
    }[];
    originals: EngineeringSourceEvidence[];
    presenceApplicability: NamespaceProfileApplicability;
    profileApplicability: NamespaceProfileApplicability;
    runtimeQualified: boolean;
  };
  declaration: EngineeringSourceEvidence;
  observation: EngineeringSourceEvidence;
  selection: GooseSourceRequest;
  dataSet: string;
  gooseId: string;
  configurationRevision: number;
  security: 'none' | 'signature' | 'signatureAndEncryption' | null;
  fixedOffsets: boolean | null;
  addressParameters: { kind: string; value: string }[];
  network: {
    appId: null | number;
    destination: null | number[];
    vlanId: null | number;
    vlanPriority: null | number;
  };
  minimumTimeMs: null | string;
  maximumTimeMs: null | string;
  members: {
    memberIndex: number;
    typeRelationship: {
      checked: number;
      status: 'agreement' | 'unknown';
      unknown: number;
    };
    valueType: GooseMemberType;
    variable: { alternate_access: MmsAlternateAccess | null; name: MmsName };
  }[];
  unresolvedRequirements: (
    | 'declaredTypeRelationship'
    | 'namespaceAndServices'
    | 'nativeIdentityAndClock'
    | 'profileAndEdition'
    | 'runtimePublication'
    | 'securityPolicy'
    | 'simulationDomain'
  )[];
}

export type NamespaceProfileApplicability =
  | {
      edition: { amendment: number; major: number };
      status: 'declaredForRules' | 'unqualifiedEdition';
    }
  | { status: 'domainNotDeclared' | 'partNotDeclared' | 'unrecorded' };

export function planGooseSource(
  request: GooseSourceRequest,
  signal: AbortSignal,
) {
  return requestClient.post<GooseSourcePlan>(
    `${root}/goose/source-plans`,
    request,
    {
      signal,
      timeout: 20_000,
    },
  );
}

export function compareEngineering(
  request: ComparisonRequest,
  signal: AbortSignal,
) {
  return requestClient.post<ComparisonPage>(`${root}/comparisons`, request, {
    signal,
    timeout: 20_000,
  });
}

const root = '/engineering/iec61850';
const source = (digest: string) => `${root}/assets/${digest}`;

export function getEngineeringStatus(signal: AbortSignal) {
  return requestClient.get<EngineeringStatus>(`${root}/status`, { signal });
}

function uploadForm(input: EngineeringCommitRequest) {
  const body = new FormData();
  body.append('file', input.file);
  return body;
}

export function uploadScl(file: File, signal: AbortSignal) {
  return requestClient.post<AssetInfo>(`${root}/assets`, uploadForm({ file }), {
    headers: { 'Content-Type': 'multipart/form-data' },
    signal,
    timeout: 35_000,
  });
}

export function uploadSupportingDocument(file: File, signal: AbortSignal) {
  return requestClient.post<AssetInfo>(
    `${root}/documents`,
    uploadForm({ file }),
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal,
      timeout: 25_000,
    },
  );
}

export function uploadNsd(file: File, role: NsdRole, signal: AbortSignal) {
  return requestClient.post<AssetInfo>(
    `${root}/nsd?role=${role}`,
    uploadForm({ file }),
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal,
      timeout: 35_000,
    },
  );
}

export function getEngineeringAsset(digest: string, signal: AbortSignal) {
  return requestClient.get<AssetInfo>(source(digest), { signal });
}

export function captureEngineeringSnapshot(
  request: EngineeringCaptureRequest,
  signal: AbortSignal,
) {
  return requestClient.post<EngineeringCaptureView>(
    `${root}/snapshots`,
    request,
    {
      signal,
      timeout: 300_000,
    },
  );
}

export function previewEngineeringAsset(
  digest: string,
  offset: number,
  limit: number,
  signal: AbortSignal,
) {
  const params: EngineeringPreviewRequest = { limit, offset };
  return requestClient.get<AssetPreview>(`${source(digest)}/preview`, {
    params,
    signal,
    timeout: 20_000,
  });
}

export function browseEngineering(
  digest: string,
  request: BrowseRequest,
  signal: AbortSignal,
) {
  return requestClient.post<BrowsePage>(`${source(digest)}/browse`, request, {
    signal,
    timeout: 20_000,
  });
}

export async function downloadEngineeringOriginal(
  digest: string,
  signal: AbortSignal,
) {
  const response = await requestClient.download<RequestResponse<Blob>>(
    `${source(digest)}/original`,
    { responseReturn: 'raw', signal, timeout: 20_000 },
  );
  return response.data;
}

type Named<T> = Exclude<T, readonly unknown[]>;

export type FieldTarget = Omit<Named<MappingField>, 'path'> & {
  path: Named<BrowseComponent>[];
};
export type MappingPurpose =
  | (Pick<Extract<WirePurpose, { kind: 'control' }>, 'kind'> & {
      policy: Named<ControlPolicy>;
      target: FieldTarget;
    })
  | (Pick<Extract<WirePurpose, { kind: 'parameter_write' }>, 'kind'> & {
      target: FieldTarget;
    })
  | (Pick<Extract<WirePurpose, { kind: 'read' }>, 'kind'> & {
      quality: FieldTarget | null;
      source_time: FieldTarget | null;
      value: FieldTarget;
    });
export type PointMapping = Omit<Named<WirePoint>, 'purpose'> & {
  purpose: MappingPurpose;
};
export type ReportMapping = Named<WireReport>;

export type GoosePublicationSource = Named<GooseSource>;
export type GoosePublicationField = Named<GooseField>;
export type GoosePublicationPoint = Omit<
  Named<GoosePoint>,
  'quality' | 'source_time' | 'value'
> & {
  quality: GoosePublicationField | null;
  source_time: GoosePublicationField | null;
  value: GoosePublicationField;
};

export type PublicationRequest = Named<EngineeringPublicationRequest>;
export type PublicationPreview = EngineeringPublicationView;
export type PublicationReceipt = EngineeringPublishView;
export type IedContract = DocumentContract;
export type StandardPart = IedContract['parts'][number]['part'];
export type DocumentRole = IedContract['documents'][number]['roles'][number];
export type SubstitutionDeclaration = IedContract['substitution'][number];

interface CapturedPublicationRecord {
  channelId: number;
  desiredRevision: string;
  baseRevision: null | string;
  sourceDigest: string;
  previewDigest: string;
  publishedBy: string;
  createdAt: string;
}

export type CapturedDeclarations =
  | {
      kind: 'published';
      snapshot: {
        contract: IedContract;
        publication: CapturedPublicationRecord;
      };
    }
  | { kind: 'unrecorded' };

export type CapturedDeclarationProvenance =
  | { kind: 'published'; snapshotDigest: string }
  | { kind: 'unrecorded' };
export function getIedContract(
  channelId: EngineeringContractRequest['channel_id'],
  signal: AbortSignal,
) {
  return requestClient.get<EngineeringContractView>(
    `${root}/channels/${channelId}/contract`,
    { signal },
  );
}
export function previewPublication(
  digest: string,
  proposal: PublicationRequest,
  signal: AbortSignal,
) {
  return requestClient.post<PublicationPreview>(
    `${source(digest)}/publication-preview`,
    proposal,
    { signal, timeout: 25_000 },
  );
}
export function publishEngineering(
  digest: string,
  proposal: PublicationRequest,
  previewDigest: string,
  signal: AbortSignal,
) {
  const request: EngineeringPublishRequest = {
    proposal,
    preview_digest: previewDigest,
  };
  return requestClient.post<PublicationReceipt>(
    `${source(digest)}/publish`,
    request,
    { signal, timeout: 45_000 },
  );
}
