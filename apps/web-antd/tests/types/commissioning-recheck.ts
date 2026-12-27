import type { CommissioningRecheckRequest } from '../../src/api/generated/commissioning-recheck-request';
import type { CommissioningRecheckView } from '../../src/api/generated/commissioning-recheck-view';

const command: CommissioningRecheckRequest = {
  channel_id: 1,
  revision: '9007199254740993',
  points: [10, 11],
  applications: [3],
};
const forged: CommissioningRecheckRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningRecheckView;
const limit: string = result.run_id;
void [command, forged, limit];
