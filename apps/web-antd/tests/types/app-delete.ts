import type { AppDeleteRequest } from '../../src/api/generated/app-delete-request';
import type { AppDeleteView } from '../../src/api/generated/app-delete-view';

const deletion: AppDeleteRequest = { expected_revision: '9223372036854775807' };
const acknowledgment: AppDeleteView = true;
// @ts-expect-error The retired query key is rejected by the management contract.
const legacy: AppDeleteRequest = { expectedRevision: '1' };
// @ts-expect-error A revision is carried as decimal text to preserve precision.
const numeric: AppDeleteRequest = { expected_revision: 1 };
void [deletion, acknowledgment, legacy, numeric];
