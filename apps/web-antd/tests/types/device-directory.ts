import type { DeviceDirectoryRequest } from '../../src/api/generated/device-directory-request';
import type { DeviceDirectoryView } from '../../src/api/generated/device-directory-view';

export const request: DeviceDirectoryRequest = {
  channel_id: 5,
  after_id: 22,
  page_size: 50,
};
export const empty: DeviceDirectoryView = { records: [], next_after_id: null };
