import type { DeviceDetailRequest } from '../../src/api/generated/device-detail-request';
import type { DeviceDetailView } from '../../src/api/generated/device-detail-view';

export const path: DeviceDetailRequest = { id: 4 };
export function display(device: DeviceDetailView): string {
  return device.device_name;
}
