import type { ControlCancelRequest } from '../../src/api/generated/control-cancel-request';
import type { ControlCancelView } from '../../src/api/generated/control-cancel-view';

const fingerprint = 'f'.repeat(64);
const request: ControlCancelRequest = {
  expected_fingerprint: fingerprint,
  idempotency_key: 'request-8',
  reason: 'Maintenance',
};
declare const response: ControlCancelView;
const retained: null | string = response.cancellation?.idempotency_key ?? null;

// @ts-expect-error Native admission accepts the current field name only.
const retired: ControlCancelRequest = { expectedFingerprint: fingerprint };
void [request, retained, retired];
