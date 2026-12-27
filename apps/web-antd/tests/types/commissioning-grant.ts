import type { CommissioningGrantRequest } from '../../src/api/generated/commissioning-grant-request';
import type { CommissioningGrantView } from '../../src/api/generated/commissioning-grant-view';

const command: CommissioningGrantRequest = {
  channel_id: 1,
  device_id: 2,
  operation: 'point_write',
  target_id: 17,
  expected_digest:
    '1010101010101010101010101010101010101010101010101010101010101010',
  applications: [],
  feedback: [],
  reason: 'Lab withdrawal',
};
const forged: CommissioningGrantRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningGrantView;
const limit: string = result.revision;
void [command, forged, limit];
