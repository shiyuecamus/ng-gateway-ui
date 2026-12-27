import type { CommissioningUpdateRequest } from '../../src/api/generated/commissioning-update-request';
import type { CommissioningUpdateView } from '../../src/api/generated/commissioning-update-view';

const command: CommissioningUpdateRequest = {
  expected_draft_rev: '9007199254740993',
  channel: null,
  devices: [],
};
const forged: CommissioningUpdateRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningUpdateView;
const limit: string = result.draft_rev;
void [command, forged, limit];
