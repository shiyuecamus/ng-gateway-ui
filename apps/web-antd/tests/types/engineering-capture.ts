import type { EngineeringCaptureRequest } from '../../src/api/generated/engineering-capture-request';
import type { EngineeringCaptureView } from '../../src/api/generated/engineering-capture-view';

const request: EngineeringCaptureRequest = {
  channel_id: 9,
  configuration_revision: '9223372036854775807',
  domains: ['IED_LD1'],
};
const positional: EngineeringCaptureRequest = [
  9,
  '9223372036854775807',
  ['IED_LD1'],
];
// @ts-expect-error Configuration revisions retain their complete decimal representation.
const lossy: EngineeringCaptureRequest = [9, 10, ['IED_LD1']];
declare const captured: EngineeringCaptureView;
if (captured.source.kind === 'mms') {
  const epoch: string = captured.source.association_epoch;
  // @ts-expect-error The former mixed-case provenance field has been retired.
  const oldEpoch = captured.source.associationEpoch;
  void [epoch, oldEpoch];
}
void [request, positional, lossy];
