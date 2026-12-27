import type { CommissioningInspectRequest } from '../../src/api/generated/commissioning-inspect-request';
import type { CommissioningInspectView } from '../../src/api/generated/commissioning-inspect-view';

const command: CommissioningInspectRequest = {
  check_id: '00000000-0000-0000-0000-000000000027',
  delivery_id: '00000000-0000-0000-0000-000000000027',
  app_id: 3,
  point_id: 17,
};
const forged: CommissioningInspectRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningInspectView;
const limit: string = result.receipt_sha256;
void [command, forged, limit];
