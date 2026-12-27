import type { CommissioningAccessRequest } from '../../src/api/generated/commissioning-access-request';
import type { CommissioningAccessView } from '../../src/api/generated/commissioning-access-view';

const command: CommissioningAccessRequest = {
  channel_id: 1,
  device_id: 2,
  operation: 'point_write',
  target_id: 17,
};
const forged: CommissioningAccessRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningAccessView;
const limit: string = result.revision;
void [command, forged, limit];
