import type { ChannelUpdateRequest } from '../../src/api/generated/channel-update-request';
import type { ChannelUpdateView } from '../../src/api/generated/channel-update-view';

import { reviewed } from './commissioning-edit';

const update: ChannelUpdateRequest = {
  id: 7,
  name: 'Line',
  driver_id: 3,
  collection_type: 0,
  period: null,
  report_type: 0,
  connection_policy: {
    read_timeout_ms: '9007199254740993',
    backoff: { max_attempts: 0, max_elapsed_time_ms: '18446744073709551615' },
  },
  driver_config: {},
  retained_driver_fields: ['reportSources'],
};
const acknowledgment: ChannelUpdateView = reviewed;
const invalidFields: ChannelUpdateRequest = {
  ...update,
  // @ts-expect-error Retention keys are mandatory and cannot be null.
  retained_driver_fields: null,
};
// @ts-expect-error The polling period must be supplied, including null.
const missingPeriod: ChannelUpdateRequest = { ...update, period: undefined };
const numericTimeout: ChannelUpdateRequest = {
  ...update,
  // @ts-expect-error Wide durations are decimal strings.
  connection_policy: { read_timeout_ms: 12 },
};
const retiredTimeout: ChannelUpdateRequest = {
  ...update,
  // @ts-expect-error The legacy policy field must not be accepted or ignored.
  connection_policy: { readTimeoutMs: '12' },
};
void [
  invalidFields,
  acknowledgment,
  missingPeriod,
  numericTimeout,
  retiredTimeout,
];
