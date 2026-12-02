// Generated from the Rust management engineering-browse contract.

/**
 * Read-only browse input with independent path and result-page limits.
 */
export type EngineeringBrowseRequest =
  | [
      (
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
          }
      ),
      number,
      number,
    ]
  | {
      /**
       * Count limit checked by the service before any response allocation.
       */
      limit: number;
      /**
       * Exact location in the immutable source graph.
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
       * Offset within the location's native declaration order.
       */
      offset: number;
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
