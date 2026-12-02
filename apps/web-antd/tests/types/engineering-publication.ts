import type { EngineeringPublicationRequest } from '../../src/api/generated/engineering-publication-request';
import type { EngineeringPublicationView } from '../../src/api/generated/engineering-publication-view';

import { mapping } from './engineering-mapping';

export const proposal = {
  target: {
    kind: 'replace',
    channel_id: 7,
    base_revision: '9223372036854775807',
  },
  channel: {
    name: 'Meter',
    driver_id: 3,
    status: 0,
    period: null,
    report_type: 1,
    connection_policy: { read_timeout_ms: '18446744073709551615' },
    connection_config: {
      protocol: 'mms',
      transport: { kind: 'tcp', port: 102 },
    },
  },
  acquisition: {
    protocol: 'mms',
    contract: {
      domains: ['MeterLD0'],
      documents: [],
      parts: [],
      substitution: [],
    },
    mapping,
  },
} satisfies EngineeringPublicationRequest;

export const invalid: EngineeringPublicationRequest = {
  ...proposal,
  // @ts-expect-error Replacement requires a decimal revision, even below the safe integer boundary.
  target: { ...proposal.target, base_revision: 2 },
};

export function priorRevision(view: EngineeringPublicationView) {
  return view.current_configuration?.applied_revision;
}
