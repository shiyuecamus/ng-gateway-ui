import type { DeviceListRequest } from '../../src/api/generated/device-list-request';
import type { DeviceListView } from '../../src/api/generated/device-list-view';

export const query: DeviceListRequest = {
  sort_by: 'device_name',
  sort_order: 'asc',
};
export function identifiers(devices: DeviceListView): number[] {
  return devices.map(({ id }) => id);
}
