import type { CommissioningSourceRequest } from '../../src/api/generated/commissioning-source-request';
import type { CommissioningSourceView } from '../../src/api/generated/commissioning-source-view';

const command: CommissioningSourceRequest = {
  expected_draft_rev: '9007199254740993',
  label: 'site',
  asset_digest:
    '0505050505050505050505050505050505050505050505050505050505050505',
};
const forged: CommissioningSourceRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningSourceView;
const limit: string = result.draft_rev;
void [command, forged, limit];
