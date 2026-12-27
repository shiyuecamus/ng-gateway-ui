import type { CommissioningDraftRequest } from '../../src/api/generated/commissioning-draft-request';
import type { CommissioningDraftView } from '../../src/api/generated/commissioning-draft-view';

const command: CommissioningDraftRequest =
  '00000000-0000-0000-0000-000000000027';
// @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
const forged: CommissioningDraftRequest = { reported_success: true };
declare const result: CommissioningDraftView;
const limit: string = result.expires_ms;
void [command, forged, limit];
