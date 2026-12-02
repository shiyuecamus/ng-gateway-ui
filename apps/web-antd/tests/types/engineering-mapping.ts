import type { EngineeringMappingRequest } from '../../src/api/generated/engineering-mapping-request';
import type { EngineeringMappingView } from '../../src/api/generated/engineering-mapping-view';

export const mapping = {
  server: 0,
  access_point: 'Main',
  points: [
    {
      name: 'Position',
      key: 'position',
      type: 1,
      purpose: {
        kind: 'control',
        target: {
          domain: 'MeterLD0',
          logical_node: 'CSWI1',
          path: [{ name: 'Pos', indices: [0] }],
        },
        policy: {
          expected_control_model: 2,
          origin_category: 3,
          origin_identifier_hex: '01',
          synchronism_check: false,
          interlocking_check: true,
          test: false,
          sbo_class: 'operate_once',
          selection_timeout_ms: '18446744073709551615',
        },
      },
    },
  ],
  reports: [],
} satisfies EngineeringMappingRequest;

export const invalid: EngineeringMappingRequest = {
  ...mapping,
  // @ts-expect-error The management mapping no longer accepts accessPoint.
  accessPoint: 'Main',
};

export function pointIndex(view: EngineeringMappingView) {
  return view.points[0]?.device_index;
}
