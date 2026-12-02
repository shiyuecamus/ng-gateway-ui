// Generated from the Rust management engineering-browse contract.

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
 * Typed location in one digest-bound engineering graph.
 */
export type BrowseLocation =
  | {
      access_point: string;
      kind: 'address_parameters';
      network: number;
      server: number;
    }
  | {
      access_point: string;
      kind: 'network_addresses';
      server: number;
    }
  | {
      data_set: string;
      domain: string;
      kind: 'data_set_members';
      logical_node: string;
      server: number;
    }
  | {
      domain: string;
      kind: 'data';
      logical_node: string;
      path: BrowseComponent[];
      server: number;
    }
  | {
      domain: string;
      kind: 'data_sets';
      logical_node: string;
      server: number;
    }
  | {
      domain: string;
      kind: 'enumeration_values';
      logical_node: string;
      path: BrowseComponent[];
      server: number;
    }
  | {
      domain: string;
      kind: 'logical_nodes';
      server: number;
    }
  | {
      domain: string;
      kind: 'report_controls';
      logical_node: string;
      server: number;
    }
  | {
      kind: 'access_points';
      server: number;
    }
  | {
      kind: 'logical_devices';
      server: number;
    };

/**
 * One bounded page, retaining its complete source identity and request location.
 */
export interface EngineeringBrowseView {
  /**
   * Immutable original-source identity.
   */
  digest: string;
  /**
   * Typed location in one digest-bound engineering graph.
   */
  location:
    | {
        access_point: string;
        kind: 'address_parameters';
        network: number;
        server: number;
      }
    | {
        access_point: string;
        kind: 'network_addresses';
        server: number;
      }
    | {
        data_set: string;
        domain: string;
        kind: 'data_set_members';
        logical_node: string;
        server: number;
      }
    | {
        domain: string;
        kind: 'data';
        logical_node: string;
        path: BrowseComponent[];
        server: number;
      }
    | {
        domain: string;
        kind: 'data_sets';
        logical_node: string;
        server: number;
      }
    | {
        domain: string;
        kind: 'enumeration_values';
        logical_node: string;
        path: BrowseComponent[];
        server: number;
      }
    | {
        domain: string;
        kind: 'logical_nodes';
        server: number;
      }
    | {
        domain: string;
        kind: 'report_controls';
        logical_node: string;
        server: number;
      }
    | {
        kind: 'access_points';
        server: number;
      }
    | {
        kind: 'logical_devices';
        server: number;
      };
  /**
   * Only the accepted bounded node page.
   */
  nodes: BrowseNodeView[];
  /**
   * Requested offset in that native sequence.
   */
  offset: number;
  /**
   * Total native children/elements, independent of returned page size.
   */
  total: number;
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
 * One node with a validated next location; clients never invent native references.
 */
export interface BrowseNodeView {
  /**
   * Established direct child count; unknown cardinality is not reported as zero.
   */
  child_count: null | number;
  /**
   * Metadata for the actual declaration role.
   */
  declaration:
    | {
        /**
         * Complete compact dimensions, retained for whole arrays and selected elements.
         */
        array_dimensions: ArrayDimensionView[];
        /**
         * Native declaration semantics, independent of SDK point categories.
         */
        definition:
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
         * Effective MMS domain, not reconstructed from displayed LD text.
         */
        domain: string;
        /**
         * Inherited FC; absent for data-object containers.
         */
        functional_constraint: null | string;
        /**
         * All evidenced FCs; a multi-FC scalar needs an explicit mapping choice.
         */
        functional_constraints: string[];
        /**
         * Selected outer-to-inner indices; a prefix still denotes a subarray.
         */
        indices: number[];
        kind: 'data';
        /**
         * Complete native path with explicit array element selections.
         */
        path: BrowseComponent[];
        /**
         * Actual local wire order and packing, empty when only SCL was supplied.
         */
        projections: ObservedProjectionView[];
      }
    | {
        conf_rev: number;
        data_set: null | ReportDataSetView;
        evidence: ReportEvidenceView;
        kind: 'report_control';
        report_id: null | string;
        report_kind: ReportKindView;
      }
    | {
        declared_class: null | string;
        kind: 'logical_node';
      }
    | {
        declared_instance: null | string;
        domain: string;
        kind: 'logical_device';
      }
    | {
        index: number;
        kind: 'network_address';
      }
    | {
        kind: 'access_point';
      }
    | {
        kind: 'address_parameter';
        value: string;
      }
    | {
        kind: 'data_set';
        observed_deletable: boolean | null;
      }
    | {
        kind: 'data_set_member';
        member_index: number;
        variable: VariableView;
      }
    | {
        kind: 'enumeration_value';
        ordinal: number;
      };
  /**
   * Exact native name, enum label or displayed concrete array ordinal.
   */
  name: string;
  /**
   * Validated next location, absent for a leaf or an unestablished element range.
   */
  target: BrowseLocation | null;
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
 * Independent observed wire projection; union child order never substitutes for it.
 */
export interface ObservedProjectionView {
  array_dimensions: ArrayDimensionView[];
  /**
   * Local wire component count; complete order remains in retained source evidence.
   */
  component_count: number;
  functional_constraint: string;
  structure_packed: boolean | null;
}
