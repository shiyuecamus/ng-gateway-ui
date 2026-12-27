import type { CommissioningListRequest } from '../../src/api/generated/commissioning-list-request';
import type { CommissioningListView } from '../../src/api/generated/commissioning-list-view';

const command: CommissioningListRequest = { scope: 'editable' };
// @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
const forged: CommissioningListRequest = { reported_success: true };
declare const result: CommissioningListView;
const limit: string | undefined = result.items[0]?.draft_rev;
void [command, forged, limit];
