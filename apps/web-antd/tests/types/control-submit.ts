import type { ControlSubmitRequest } from '../../src/api/generated/control-submit-request';
import type { ControlSubmitView } from '../../src/api/generated/control-submit-view';

const command: ControlSubmitRequest = {
  operation: 'point_write',
  target_id: 19,
  idempotency_key: 'fresh-intent',
  expected_channel_id: 7,
  expected_device_id: 8,
  expected_configuration_revision: '9007199254740993',
  input: false,
};
// @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
const forged: ControlSubmitRequest = { ...command, reported_success: true };
declare const result: ControlSubmitView;
const limit: string = result.configuration_revision;
void [command, forged, limit];
