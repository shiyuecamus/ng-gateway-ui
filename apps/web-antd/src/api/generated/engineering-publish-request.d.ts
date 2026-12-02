// Generated from the Rust management engineering-publish contract.

/**
 * A publish operation accepts the exact proposal and its previously reviewed identity.
 */
export type EngineeringPublishRequest =
  | [
      (
        | [
            (
              | {
                  /**
                   * Positive exact desired revision used in the preview.
                   */
                  base_revision: string;
                  /**
                   * Channel being replaced.
                   */
                  channel_id: number;
                  kind: 'replace';
                }
              | {
                  kind: 'create';
                }
            ),
            (
              | [
                  string,
                  number,
                  0 | 1,
                  null | number,
                  0 | 1,
                  ChannelConnectionPolicyRequest1,
                  (
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      }
                  ),
                ]
              | {
                  /**
                   * Driver-owned transport and association options.
                   */
                  connection_config:
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      };
                  connection_policy: ChannelConnectionPolicyRequest;
                  /**
                   * Existing driver selection.
                   */
                  driver_id: number;
                  /**
                   * Operator's channel name.
                   */
                  name: string;
                  /**
                   * Polling period in milliseconds if the selected mode requires one.
                   */
                  period?: null | number;
                  /**
                   * Report-on-change or report-always selection.
                   */
                  report_type: 0 | 1;
                  /**
                   * Explicit activation intent.
                   */
                  status: 0 | 1;
                }
            ),
            (
              | {
                  /**
                   * Complete GOOSE mapping request.
                   */
                  mapping:
                    | [Device[], Source[], Point[]]
                    | {
                        devices: Device[];
                        points: Point[];
                        sources: Source[];
                      };
                  protocol: 'goose';
                }
              | {
                  contract: IedContract;
                  /**
                   * Complete MMS mapping request.
                   */
                  mapping:
                    | [number, null | string, PointMapping[], ReportMapping[]]
                    | {
                        access_point?: null | string;
                        points: PointMapping[];
                        reports: ReportMapping[];
                        server: number;
                      };
                  protocol: 'mms';
                }
            ),
          ]
        | {
            /**
             * Complete protocol-specific mapping.
             */
            acquisition:
              | {
                  /**
                   * Complete GOOSE mapping request.
                   */
                  mapping:
                    | [Device[], Source[], Point[]]
                    | {
                        devices: Device[];
                        points: Point[];
                        sources: Source[];
                      };
                  protocol: 'goose';
                }
              | {
                  contract: IedContract;
                  /**
                   * Complete MMS mapping request.
                   */
                  mapping:
                    | [number, null | string, PointMapping[], ReportMapping[]]
                    | {
                        access_point?: null | string;
                        points: PointMapping[];
                        reports: ReportMapping[];
                        server: number;
                      };
                  protocol: 'mms';
                };
            /**
             * Reviewed channel settings.
             */
            channel:
              | [
                  string,
                  number,
                  0 | 1,
                  null | number,
                  0 | 1,
                  ChannelConnectionPolicyRequest1,
                  (
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      }
                  ),
                ]
              | {
                  /**
                   * Driver-owned transport and association options.
                   */
                  connection_config:
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      };
                  connection_policy: ChannelConnectionPolicyRequest;
                  /**
                   * Existing driver selection.
                   */
                  driver_id: number;
                  /**
                   * Operator's channel name.
                   */
                  name: string;
                  /**
                   * Polling period in milliseconds if the selected mode requires one.
                   */
                  period?: null | number;
                  /**
                   * Report-on-change or report-always selection.
                   */
                  report_type: 0 | 1;
                  /**
                   * Explicit activation intent.
                   */
                  status: 0 | 1;
                };
            /**
             * Create or exact-revision replacement.
             */
            target:
              | {
                  /**
                   * Positive exact desired revision used in the preview.
                   */
                  base_revision: string;
                  /**
                   * Channel being replaced.
                   */
                  channel_id: number;
                  kind: 'replace';
                }
              | {
                  kind: 'create';
                };
          }
      ),
      string,
    ]
  | {
      /**
       * Identity of the complete admitted preview.
       */
      preview_digest: string;
      /**
       * Reviewed proposal to recompute before committing.
       */
      proposal:
        | [
            (
              | {
                  /**
                   * Positive exact desired revision used in the preview.
                   */
                  base_revision: string;
                  /**
                   * Channel being replaced.
                   */
                  channel_id: number;
                  kind: 'replace';
                }
              | {
                  kind: 'create';
                }
            ),
            (
              | [
                  string,
                  number,
                  0 | 1,
                  null | number,
                  0 | 1,
                  ChannelConnectionPolicyRequest1,
                  (
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      }
                  ),
                ]
              | {
                  /**
                   * Driver-owned transport and association options.
                   */
                  connection_config:
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      };
                  connection_policy: ChannelConnectionPolicyRequest;
                  /**
                   * Existing driver selection.
                   */
                  driver_id: number;
                  /**
                   * Operator's channel name.
                   */
                  name: string;
                  /**
                   * Polling period in milliseconds if the selected mode requires one.
                   */
                  period?: null | number;
                  /**
                   * Report-on-change or report-always selection.
                   */
                  report_type: 0 | 1;
                  /**
                   * Explicit activation intent.
                   */
                  status: 0 | 1;
                }
            ),
            (
              | {
                  /**
                   * Complete GOOSE mapping request.
                   */
                  mapping:
                    | [Device[], Source[], Point[]]
                    | {
                        devices: Device[];
                        points: Point[];
                        sources: Source[];
                      };
                  protocol: 'goose';
                }
              | {
                  contract: IedContract;
                  /**
                   * Complete MMS mapping request.
                   */
                  mapping:
                    | [number, null | string, PointMapping[], ReportMapping[]]
                    | {
                        access_point?: null | string;
                        points: PointMapping[];
                        reports: ReportMapping[];
                        server: number;
                      };
                  protocol: 'mms';
                }
            ),
          ]
        | {
            /**
             * Complete protocol-specific mapping.
             */
            acquisition:
              | {
                  /**
                   * Complete GOOSE mapping request.
                   */
                  mapping:
                    | [Device[], Source[], Point[]]
                    | {
                        devices: Device[];
                        points: Point[];
                        sources: Source[];
                      };
                  protocol: 'goose';
                }
              | {
                  contract: IedContract;
                  /**
                   * Complete MMS mapping request.
                   */
                  mapping:
                    | [number, null | string, PointMapping[], ReportMapping[]]
                    | {
                        access_point?: null | string;
                        points: PointMapping[];
                        reports: ReportMapping[];
                        server: number;
                      };
                  protocol: 'mms';
                };
            /**
             * Reviewed channel settings.
             */
            channel:
              | [
                  string,
                  number,
                  0 | 1,
                  null | number,
                  0 | 1,
                  ChannelConnectionPolicyRequest1,
                  (
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      }
                  ),
                ]
              | {
                  /**
                   * Driver-owned transport and association options.
                   */
                  connection_config:
                    | boolean
                    | JsonValue[]
                    | null
                    | number
                    | string
                    | {
                        [k: string]: JsonValue | undefined;
                      };
                  connection_policy: ChannelConnectionPolicyRequest;
                  /**
                   * Existing driver selection.
                   */
                  driver_id: number;
                  /**
                   * Operator's channel name.
                   */
                  name: string;
                  /**
                   * Polling period in milliseconds if the selected mode requires one.
                   */
                  period?: null | number;
                  /**
                   * Report-on-change or report-always selection.
                   */
                  report_type: 0 | 1;
                  /**
                   * Explicit activation intent.
                   */
                  status: 0 | 1;
                };
            /**
             * Create or exact-revision replacement.
             */
            target:
              | {
                  /**
                   * Positive exact desired revision used in the preview.
                   */
                  base_revision: string;
                  /**
                   * Channel being replaced.
                   */
                  channel_id: number;
                  kind: 'replace';
                }
              | {
                  kind: 'create';
                };
          };
    };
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
 * One complete reviewed scalar mapping.
 */
export type PointMapping =
  | [string, string, 0 | 1, null | string, MappingPurpose]
  | {
      key: string;
      name: string;
      purpose: MappingPurpose;
      type: 0 | 1;
      unit?: null | string;
    };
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
      quality?: FieldTarget | null;
      source_time?: FieldTarget | null;
      value: FieldTarget;
    };
/**
 * Exact location of a native IEC field.
 */
export type FieldTarget =
  | [null | string, string, string, BrowseComponent[]]
  | {
      domain: string;
      functional_constraint?: null | string;
      logical_node: string;
      path: BrowseComponent[];
    };
/**
 * One native component with ordered array indices.
 */
export type BrowseComponent =
  | [string, number[]]
  | {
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
    };
/**
 * Explicit CO policy and exact wide timeouts.
 */
export type ControlPolicy =
  | [
      number,
      number,
      string,
      boolean,
      boolean,
      boolean,
      null | SelectionClass,
      DecimalU64 | null,
      DecimalU64 | null,
    ]
  | {
      expected_control_model: number;
      interlocking_check: boolean;
      origin_category: number;
      origin_identifier_hex: string;
      sbo_class?: null | SelectionClass;
      selection_timeout_ms?: DecimalU64 | null;
      synchronism_check: boolean;
      termination_timeout_ms?: DecimalU64 | null;
      test: boolean;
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
 * Explicit RCB owner, live identity expectation and ordered points.
 */
export type ReportMapping =
  | [string, string, string, string, ReportReservation, ReportPointMapping[]]
  | {
      domain: string;
      logical_node: string;
      points: ReportPointMapping[];
      report_id: string;
      report_name: string;
      reservation: ReportReservation;
    };
/**
 * Ordered member assignments for one proposal point.
 */
export type ReportPointMapping =
  | [number, number, null | number, null | number]
  | {
      point_index: number;
      quality_member?: null | number;
      time_member?: null | number;
      value_member: number;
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
 * Gateway display identity of a selected protocol domain.
 */
export type Device =
  | [string, string]
  | {
      domain: string;
      name: string;
    };
/**
 * Point selection and independent quality and time evidence.
 */
export type Point =
  | [
      number,
      string,
      string,
      0 | 1,
      null | string,
      Field,
      Field | null,
      Field | null,
    ]
  | {
      key: string;
      name: string;
      quality?: Field | null;
      source_index: number;
      source_time?: Field | null;
      type: 0 | 1;
      unit?: null | string;
      value: Field;
    };
/**
 * Bound scalar field within one ordered native source member.
 */
export type Field =
  | [number, Step[]]
  | {
      member_index: number;
      path: Step[];
    };
/**
 * One exact path axis, independently of any display text.
 */
export type Step = number | string;
/**
 * Reviewed subscriber policy and exact native source selection.
 */
export type Source =
  | [
      string,
      SourceSelection,
      [number, number, number, number, number, number],
      Tag,
      TrafficDomain,
      number,
      number,
      number,
      number,
    ]
  | {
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
  firmware?: null | string;
  /**
   * Optional declared manufacturer; absent is explicitly unknown.
   */
  manufacturer?: null | string;
  /**
   * Optional declared device model.
   */
  model?: null | string;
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
  locator?: null | string;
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
 * Exact timeouts and retry settings in the management representation.
 */
export interface ChannelConnectionPolicyRequest {
  backoff?: ChannelRetryPolicyRequest;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  connect_timeout_ms?: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  read_timeout_ms?: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  write_timeout_ms?: string;
}
/**
 * Optional reconnect settings.
 */
export interface ChannelRetryPolicyRequest {
  /**
   * Initial elapsed time before the next try, as decimal milliseconds.
   */
  initial_interval_ms?: string;
  /**
   * Maximum retry count. Null allows retries without an attempt limit.
   */
  max_attempts?: null | number;
  /**
   * Optional retry time limit, as decimal milliseconds.
   */
  max_elapsed_time_ms?: DecimalU64 | null;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  max_interval_ms?: string;
  /**
   * Exponential backoff multiplier.
   */
  multiplier?: number;
  /**
   * Fractional randomization factor.
   */
  randomization_factor?: number;
}
/**
 * Exact timeouts and retry settings in the management representation.
 */
export interface ChannelConnectionPolicyRequest1 {
  backoff?: ChannelRetryPolicyRequest;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  connect_timeout_ms?: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  read_timeout_ms?: string;
  /**
   * A lossless unsigned 64-bit integer on the management wire.
   */
  write_timeout_ms?: string;
}
