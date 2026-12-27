import type { CommissioningEntriesRequest } from '../../src/api/generated/commissioning-entries-request';
import type { CommissioningEntriesView } from '../../src/api/generated/commissioning-entries-view';

const command: CommissioningEntriesRequest = {
  draft_rev: '9007199254740993',
  source_id: '00000000-0000-0000-0000-000000000027',
  count: 64,
  purpose: 'point',
};
const forged: CommissioningEntriesRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningEntriesView;
const limit: string = result.draft_rev;
void [command, forged, limit];
