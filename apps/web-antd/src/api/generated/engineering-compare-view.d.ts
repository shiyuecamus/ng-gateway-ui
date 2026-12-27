// Generated from the Rust management engineering-compare contract.

/**
 * Complete bounded per-fact evidence; large source directories remain browsable by digest.
 */
export type ComparisonEvidenceView =
  | {
      axes: ArrayDimensionView[];
      kind: 'dimensions';
    }
  | {
      buffer_time_ms: number;
      conf_rev: number;
      data_set: null | ReportDataSetView;
      evidence: ReportEvidenceView;
      integrity_period_ms: number;
      kind: 'report';
      options: ComparisonReportOptionsView;
      report_id: null | string;
      report_kind: ReportKindView;
      triggers: ComparisonReportTriggersView;
    }
  | {
      count: null | number;
      kind: 'declaration_values';
    }
  | {
      data_change: boolean;
      data_update: boolean;
      kind: 'change_triggers';
      quality_change: boolean;
    }
  | {
      definition: DataDeclarationView;
      kind: 'representation';
    }
  | {
      kind: 'boolean';
      value: boolean | null;
    }
  | {
      kind: 'data_set';
      member_count: number;
    }
  | {
      kind: 'enumeration';
      label_count: number;
      type_id: string;
    }
  | {
      kind: 'member';
      variable: VariableView;
    }
  | {
      kind: 'text';
      value: null | string;
    };
/**
 * Objects, structures and native values remain different declaration roles.
 */
export type DataDeclarationView =
  | {
      cdc: null | string;
      kind: 'data_object';
    }
  | {
      data_type: PrimitiveView;
      kind: 'value';
    }
  | {
      kind: 'enumeration';
      type_id: string;
    }
  | {
      kind: 'structure';
    };
/**
 * Exact range cardinality and all-elements semantics survive engineering browsing.
 */
export type AccessSelectionView =
  | {
      count: number;
      kind: 'index_range';
      low_index: number;
    }
  | {
      index: number;
      kind: 'index';
    }
  | {
      kind: 'all_elements';
    }
  | {
      kind: 'component';
      name: string;
    };
/**
 * Exact MMS object scope; association and VMD names never acquire a synthetic domain.
 */
export type ObjectNameView =
  | {
      domain: string;
      item: string;
      kind: 'domain';
    }
  | {
      item: string;
      kind: 'association';
    }
  | {
      item: string;
      kind: 'vmd';
    };
/**
 * Source qualification prevents a live diagnostic from becoming an allocation claim.
 */
export type ReportEvidenceView =
  | {
      enabled: boolean;
      entry_id_hex: null | string;
      general_interrogation: boolean;
      kind: 'observed';
      owner_hex: null | string;
      purge_buffer: boolean | null;
      reservation: boolean | null;
      reservation_time_seconds: null | number;
      sequence_number: number;
      time_of_entry_hex: null | string;
    }
  | {
      instance_number: null | number;
      kind: 'declared';
      template_name: string;
    };
/**
 * Native report buffering mode.
 */
export type ReportKindView = 'buffered' | 'unbuffered';
/**
 * Orthogonal facts retain their own conflicts and unknown evidence.
 */
export type ComparisonReasonView =
  | 'access_rights'
  | 'array_dimensions'
  | 'array_packing'
  | 'buffer_time'
  | 'change_triggers'
  | 'configuration_revision'
  | 'data_object_cdc'
  | 'default_values'
  | 'device_edition'
  | 'enumeration_labels'
  | 'ied_name'
  | 'instance_values'
  | 'integrity_period'
  | 'logical_node_class'
  | 'member'
  | 'ordered_members'
  | 'presence'
  | 'report_allocation'
  | 'report_data_set'
  | 'report_id'
  | 'report_kind'
  | 'report_options'
  | 'report_triggers'
  | 'representation'
  | 'structure_packing'
  | 'transience'
  | 'value_kind';
/**
 * Agreement describes only one fact; it never grants conformance or control authority.
 */
export type ComparisonStatusView =
  | 'agreement'
  | 'conflict'
  | 'declared_only'
  | 'observed_only'
  | 'unknown';

/**
 * Both original digests and capture provenance stay inseparable from the diagnostic.
 */
export interface EngineeringCompareView {
  declaration: AssetInfoView;
  declaration_server: number;
  domains: string[];
  findings: ComparisonFindingView[];
  observation: AssetInfoView;
  observation_server: number;
  offset: number;
  summary: ComparisonSummaryView;
  total: number;
  total_facts: number;
}
/**
 * Immutable asset metadata returned consistently by ingestion, capture and reads.
 */
export interface AssetInfoView {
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
         * Isolated connection generation.
         */
        association_epoch: string;
        /**
         * Host-issued capture identity.
         */
        capture_id: string;
        /**
         * Last successful directory step.
         */
        completed_at: string;
        /**
         * Temporary connection configuration.
         */
        configuration_epoch: string;
        /**
         * Originating commissioning draft.
         */
        draft_id: string;
        /**
         * Revision on which the connection was explicitly requested.
         */
        draft_revision: string;
        /**
         * Exact native driver artifact.
         */
        driver_sha256: string;
        /**
         * Canonical original literal socket address.
         */
        endpoint: string;
        kind: 'draft_mms';
        /**
         * Start of the acquisition.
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
/**
 * One fact with separate declaration and observation evidence.
 */
export interface ComparisonFindingView {
  declaration: ComparisonEvidenceView | null;
  location: ComparisonLocationView;
  observation: ComparisonEvidenceView | null;
  reason: ComparisonReasonView;
  status: ComparisonStatusView;
}
/**
 * Bounded native type descriptor, retaining widths and exact declared identity.
 */
export interface PrimitiveView {
  /**
   * Actual MMS TimeOfDay date choice, where observed.
   */
  binary_time_date: boolean | null;
  /**
   * Actual MMS floating exponent width, where observed.
   */
  exponent_width_bits: null | number;
  /**
   * &'a str/octet maximum, where declared.
   */
  max_length: null | number;
  /**
   * Protocol type family, not a gateway SDK coercion.
   */
  name: string;
  /**
   * Declaration and observation are separate evidence origins.
   */
  origin: 'declared' | 'observed';
  /**
   * Integer/float width in bits, where declared.
   */
  width_bits: null | number;
  /**
   * Exact MMS signed length, including variable constraints; never narrowed to u16.
   */
  wire_length: null | number;
}
/**
 * One compact outer-to-inner axis of a native array declaration.
 */
export interface ArrayDimensionView {
  /**
   * Cardinality of this exact axis, without expanding its elements.
   */
  count: null | number;
  /**
   * Exact symbolic reference and its retained declaration evidence, when present.
   */
  count_reference: CountReferenceView | null;
  /**
   * Observed MMS packing; absent when the source establishes only SCL declarations.
   */
  packed: boolean | null;
}
/**
 * Count evidence cannot establish a runtime value or write permission.
 */
export interface CountReferenceView {
  /**
   * DA/BDA name within the same source type definition.
   */
  name: string;
  /**
   * Origin or unresolved condition of the array cardinality.
   */
  resolution:
    | 'instance_override'
    | 'missing_value'
    | 'non_uniform_instances'
    | 'setting_group_dependent'
    | 'template_and_instance'
    | 'template_default';
  /**
   * Uniform value kind of the underlying declared count evidence.
   */
  value_kind: null | string;
}
/**
 * One ordered member's complete wire reference and access description.
 */
export interface VariableView {
  alternate_access: NativeAlternateAccess | null;
  name: ObjectNameView;
}
/**
 * Access alternatives remain ordered, recursive and unexpanded.
 */
export interface NativeAlternateAccess {
  entries: AccessEntryView[];
}
/**
 * Named output components are distinct from the selected input component.
 */
export interface AccessEntryView {
  component_name: null | string;
  nested: NativeAlternateAccess | null;
  selection: AccessSelectionView;
}
/**
 * Exact list owner, independently of the report control block's owner.
 */
export interface ReportDataSetView {
  domain: string;
  logical_node: string;
  name: string;
}
/**
 * Native options observed or declared for one report.
 */
export interface ComparisonReportOptionsView {
  buffer_overflow: boolean | null;
  conf_rev: boolean;
  data_reference: boolean;
  data_set_name: boolean;
  entry_id: boolean;
  reason_for_inclusion: boolean;
  report_time_stamp: boolean;
  sequence_number: boolean;
}
/**
 * Triggers associated with this exact report control block.
 */
export interface ComparisonReportTriggersView {
  data_change: boolean;
  data_update: boolean;
  general_interrogation: boolean | null;
  integrity: boolean;
  quality_change: boolean;
}
/**
 * Exact identity components and ordered member slot, without display-text parsing.
 */
export interface ComparisonLocationView {
  domain: string;
  functional_constraint: null | string;
  logical_node: null | string;
  member_index: null | number;
  path: string[];
}
/**
 * Counts cover all compared facts, independently of the accepted result page.
 */
export interface ComparisonSummaryView {
  agreement: number;
  conflict: number;
  declared_only: number;
  observed_only: number;
  unknown: number;
}
