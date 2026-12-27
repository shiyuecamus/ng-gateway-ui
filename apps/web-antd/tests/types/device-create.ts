import type { DeviceCreateRequest } from '../../src/api/generated/device-create-request';
import type { DeviceCreateView } from '../../src/api/generated/device-create-view';

import { reviewed } from './commissioning-edit';

export const input: DeviceCreateRequest = {
  channel_id: 1,
  device_name: 'Meter',
  device_type: 'modbus',
  driver_config: { slaveId: 3 },
};
export const created: DeviceCreateView = reviewed;
