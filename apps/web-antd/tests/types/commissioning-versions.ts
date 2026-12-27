import type { CommissioningCreateRequest } from '../../src/api/generated/commissioning-create-request';
import type { CommissioningVersionsRequest } from '../../src/api/generated/commissioning-versions-request';
import type { CommissioningVersionsView } from '../../src/api/generated/commissioning-versions-view';

export const cursor: CommissioningVersionsRequest = {
  head: '9007199254740993',
  before: '42',
};
export function restore(
  value: CommissioningVersionsView,
): CommissioningCreateRequest {
  const row = value.versions[0];
  if (!row) throw new Error('Missing history');
  return {
    protocol: 'iec104',
    request_id: '00000000-0000-0000-0000-000000000027',
    channel_id: value.channel_id,
    restore: {
      expected_revision: value.head,
      from_revision: row.revision,
      content_sha256: row.content_sha256,
    },
  };
}
export const bad: CommissioningVersionsRequest = {
  // @ts-expect-error Revisions cannot be rounded by JavaScript.
  before: Number(9_007_199_254_740_993n),
};
