import type { DeviceUpdateRequest } from '../../src/api/generated/device-update-request';
import type { DeviceUpdateView } from '../../src/api/generated/device-update-view';

import { reviewed } from './commissioning-edit';

const keep: DeviceUpdateRequest = {
  id: 7,
  channel_id: 3,
  device_name: 'Line',
  device_type: 'demo',
};
const clear: DeviceUpdateRequest = { ...keep, driver_config: null };
const assign: DeviceUpdateRequest = { ...keep, driver_config: { address: 4 } };
const acknowledgment: DeviceUpdateView = reviewed;
// @ts-expect-error Status requires its own command.
const status: DeviceUpdateRequest = { ...keep, status: 1 };
// @ts-expect-error The device type requires a value.
const missingType: DeviceUpdateRequest = { ...keep, device_type: null };
void [clear, assign, acknowledgment, status, missingType];
