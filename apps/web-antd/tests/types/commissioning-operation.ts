import type { CommissioningOperationRequest } from '../../src/api/generated/commissioning-operation-request';
import type { CommissioningOperationView } from '../../src/api/generated/commissioning-operation-view';
import type { EngineeringCommitView } from '../../src/api/generated/engineering-commit-view';

const request: CommissioningOperationRequest = {
  draft_id: '00000000-0000-0000-0000-000000000007',
  expected_draft_rev: '9223372036854775807',
  operation: 'mms',
  domains: ['IED_LD1'],
};
const positional: CommissioningOperationRequest = [
  '00000000-0000-0000-0000-000000000007',
  '9223372036854775807',
  'mms',
  null,
  null,
  null,
  ['IED_LD1'],
];
// @ts-expect-error Draft revisions retain the full decimal representation.
const lossy: CommissioningOperationRequest = [
  'draft',
  10,
  'mms',
  null,
  null,
  null,
  ['IED_LD1'],
];
declare const task: CommissioningOperationView;
declare const captured: EngineeringCommitView;
if (captured.source.kind === 'mms') {
  const epoch: string = captured.source.association_epoch;
  // @ts-expect-error The former mixed-case provenance field has been retired.
  const oldEpoch = captured.source.associationEpoch;
  void [epoch, oldEpoch];
}
if (captured.source.kind === 'draft_mms') {
  const identity: string = captured.source.draft_id;
  // @ts-expect-error A draft cannot certify an installed documentary contract.
  const forged = captured.source.declarations;
  void [identity, forged];
}
void [request, positional, lossy, task.mms];
