import type { ControlReconcileRequest } from '../../src/api/generated/control-reconcile-request';
import type { ControlReconcileView } from '../../src/api/generated/control-reconcile-view';

const fingerprint = 'a'.repeat(64);
const request: ControlReconcileRequest = {
  evidence: { reference: 'instrumented-lab-peer' },
  expected_fingerprint: fingerprint,
  reason: 'Checked the original target',
};
declare const response: ControlReconcileView;
const eventCount: string = response.event_count;

const forged: ControlReconcileRequest = {
  ...request,
  // @ts-expect-error The state is established by the authenticated host.
  state: 'protocolSucceeded',
};
void [request, eventCount, forged];
