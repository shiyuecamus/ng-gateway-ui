import type { ChannelCreateRequest } from '../../src/api/generated/channel-create-request';
import type { ChannelCreateView } from '../../src/api/generated/channel-create-view';

import { reviewed } from './commissioning-edit';

export const input: ChannelCreateRequest = {
  name: 'Remote',
  driver_id: 3,
  status: 1,
  collection_type: 1,
  period: 400,
  report_type: 0,
  connection_policy: { connect_timeout_ms: '500' },
  driver_config: { byteOrder: 1 },
};
export const created: ChannelCreateView = reviewed;
