import type { EngineeringCompareRequest } from '../../src/api/generated/engineering-compare-request';
import type { EngineeringCompareView } from '../../src/api/generated/engineering-compare-view';

const declaration = { digest: 'a0'.repeat(32), server: 0 };
const observation = { digest: 'b1'.repeat(32), server: 0 };
const named: EngineeringCompareRequest = {
  declaration,
  observation,
  domains: ['MeterLD0'],
  statuses: ['declared_only'],
  offset: 0,
  limit: 3,
};
const positional: EngineeringCompareRequest = [
  [declaration.digest, declaration.server],
  [observation.digest, observation.server],
  ['MeterLD0'],
  [],
  0,
  3,
];

export function observedRevision(view: EngineeringCompareView) {
  const source = view.observation.source;
  return source.kind === 'mms' ? BigInt(source.configuration_revision) : null;
}

const invalid: EngineeringCompareRequest = {
  declaration,
  observation,
  domains: ['MeterLD0'],
  // @ts-expect-error The retired result status cannot enter the filter.
  statuses: ['declaredOnly'],
  offset: 0,
  limit: 3,
};

export { invalid, named, positional };
