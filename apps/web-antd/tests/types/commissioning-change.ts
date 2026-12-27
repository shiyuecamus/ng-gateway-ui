import type { CommissioningChangeRequest } from '../../src/api/generated/commissioning-change-request';
import type { CommissioningChangeView } from '../../src/api/generated/commissioning-change-view';

const command: CommissioningChangeRequest = {
  draft_id: '00000000-0000-0000-0000-000000000027',
  draft_rev: '9007199254740993',
  change_id: '00000000-0000-0000-0000-000000000027',
  preview_id: '00000000-0000-0000-0000-000000000027',
  preview_digest:
    '1212121212121212121212121212121212121212121212121212121212121212',
  confirmed_reconnect_channels: [1],
};
const forged: CommissioningChangeRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningChangeView;
const limit: string | undefined = result.channels[0]?.target_revision;
void [command, forged, limit];
