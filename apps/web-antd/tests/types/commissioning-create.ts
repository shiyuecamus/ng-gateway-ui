import type { CommissioningCreateRequest } from '../../src/api/generated/commissioning-create-request';
import type { CommissioningCreateView } from '../../src/api/generated/commissioning-create-view';

const command: CommissioningCreateRequest = {
  request_id: '00000000-0000-0000-0000-000000000027',
  protocol: 'opcua',
  devices: [],
};
const forged: CommissioningCreateRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningCreateView;
const limit: string = result.draft_rev;
void [command, forged, limit];
