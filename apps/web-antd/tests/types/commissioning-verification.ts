import type { CommissioningVerificationRequest } from '../../src/api/generated/commissioning-verification-request';
import type { CommissioningVerificationView } from '../../src/api/generated/commissioning-verification-view';

const command: CommissioningVerificationRequest = {
  point_id: 17,
  app_id: 3,
  limit: 1,
};
const forged: CommissioningVerificationRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningVerificationView;
const limit: string = result.summary.attempt;
void [command, forged, limit];
