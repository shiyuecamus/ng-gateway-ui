import type { CommissioningStartRequest } from '../../src/api/generated/commissioning-start-request';
import type { CommissioningStartView } from '../../src/api/generated/commissioning-start-view';

const command: CommissioningStartRequest = {
  expected_draft_rev: '9007199254740993',
  mode: 'observe',
  duration_secs: 15,
};
const forged: CommissioningStartRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningStartView;
const limit: string = result.expires_ms;
void [command, forged, limit];
