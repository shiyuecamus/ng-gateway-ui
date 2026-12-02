import type { AppQueueChangeRequest } from '../../src/api/generated/app-queue-change-request';
import type { AppQueueChangeView } from '../../src/api/generated/app-queue-change-view';

const request: AppQueueChangeRequest = {
  edit: {
    expected_revision: '9007199254740993',
    patch: { buffer_enabled: false, drop_policy: 0, latest_capacity: '0' },
  },
  request_id: '00000000-0000-0000-0000-000000000001',
};

// @ts-expect-error Submitted quantities are decimal strings, even below 2^53.
const numeric: AppQueueChangeRequest['edit']['patch'] = { capacity: 0 };
// @ts-expect-error An absent non-nullable setting keeps its current value.
const clearing: AppQueueChangeRequest['edit']['patch'] = { capacity: null };
const retired: AppQueueChangeRequest = {
  edit: request.edit,
  // @ts-expect-error The previous HTTP key for the request ID has retired.
  requestId: request.request_id,
};

declare const view: AppQueueChangeView;
const revision: string = view.receipt.desired_revision;
const latest: null | string = view.receipt.edit.patch.latest_capacity;
const observed: string | undefined = view.running?.policy_revision;
// @ts-expect-error Receipt timestamps are decimal strings.
const time: number = view.receipt.created_at_ms;
// @ts-expect-error The previous HTTP key for the operation ID has retired.
const oldOperation: string = view.receipt.operationId;

void [
  numeric,
  clearing,
  retired,
  revision,
  latest,
  observed,
  time,
  oldOperation,
];
