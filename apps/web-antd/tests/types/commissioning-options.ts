import type { CommissioningOptionsRequest } from '../../src/api/generated/commissioning-options-request';
import type { CommissioningOptionsView } from '../../src/api/generated/commissioning-options-view';

const command: CommissioningOptionsRequest = null;
// @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
const forged: CommissioningOptionsRequest = { reported_success: true };
declare const result: CommissioningOptionsView;
const limit: string = result.max_input_bytes;
const ceiling: string = result.capacity.publication_ceiling;
void [command, forged, limit, ceiling];
