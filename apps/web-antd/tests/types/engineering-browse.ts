import type { EngineeringBrowseRequest } from '../../src/api/generated/engineering-browse-request';
import type { EngineeringBrowseView } from '../../src/api/generated/engineering-browse-view';

const named: EngineeringBrowseRequest = {
  location: {
    kind: 'data',
    server: 0,
    domain: 'MeterLD0',
    logical_node: 'GGIO1',
    path: [{ name: 'Voltage', indices: [0] }],
  },
  offset: 0,
  limit: 10,
};
const positional: EngineeringBrowseRequest = [
  {
    kind: 'data',
    server: 0,
    domain: 'MeterLD0',
    logical_node: 'GGIO1',
    path: [['Voltage', [0]]],
  },
  0,
  10,
];

export function nextLocation(view: EngineeringBrowseView) {
  const node = view.nodes[0];
  if (node?.declaration.kind === 'data_set_member') {
    const access = node.declaration.variable.alternate_access;
    const selector = access?.entries[0]?.selection;
    if (selector?.kind === 'index_range') return selector.low_index;
  }
  return node?.target;
}

const invalid: EngineeringBrowseRequest = {
  location: {
    kind: 'data',
    server: 0,
    domain: 'MeterLD0',
    // @ts-expect-error The management location only accepts the canonical field.
    logicalNode: 'GGIO1',
    path: [],
  },
  offset: 0,
  limit: 10,
};

export { invalid, named, positional };
