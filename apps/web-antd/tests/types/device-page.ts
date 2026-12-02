import type { DevicePageRequest } from '../../src/api/generated/device-page-request';
import type {
  DevicePageRecord,
  DevicePageView,
} from '../../src/api/generated/device-page-view';

const query: DevicePageRequest = {
  channel_id: '42',
  sort_by: 'device_name',
  sort_order: 'asc',
  status: 0,
};
const row: DevicePageRecord = {
  channel_id: 42,
  device_name: 'Pump',
  device_type: 'fixture',
  driver_config: { intervals: [5, null] },
  id: 7,
  status: 0,
};
const page: DevicePageView = {
  records: [row],
  total: '1',
  pages: 1,
  page: 1,
  page_size: 50,
};
// @ts-expect-error The old channel field name is not part of this request.
const legacy: DevicePageRequest = { channelId: '42' };
// @ts-expect-error Sort directions are lowercase on the wire.
const invalidOrder: DevicePageRequest = { sort_order: 'ASC' };
// @ts-expect-error Device configurations only appear in the response.
const configInRequest: DevicePageRequest = { driver_config: {} };
void [query, page, legacy, invalidOrder, configInRequest];
