import type { PointPageRequest } from '../../src/api/generated/point-page-request';
import type {
  PointPageRecord,
  PointPageView,
} from '../../src/api/generated/point-page-view';

const query: PointPageRequest = {
  device_id: '42',
  sort_by: 'name',
  sort_order: 'desc',
  data_type: 5,
};
const row: PointPageRecord = {
  access_mode: 2,
  data_type: 5,
  device_id: 42,
  driver_config: { address: [22, true] },
  id: 7,
  key: 'pressure',
  max_value: 200.5,
  min_value: -1.25,
  name: 'Pressure',
  transform_data_type: 7,
  transform_negate: true,
  transform_offset: null,
  transform_scale: 0.125,
  type: 0,
  unit: 'kPa',
};
const page: PointPageView = {
  records: [row],
  total: '1',
  pages: 1,
  page: 1,
  page_size: 50,
};
// @ts-expect-error The old sort field name is not part of this request.
const legacy: PointPageRequest = { sortBy: 'name' };
// @ts-expect-error Sort directions are lowercase on the wire.
const invalidOrder: PointPageRequest = { sort_order: 'DESC' };
// @ts-expect-error Driver configuration only appears in the response.
const configInRequest: PointPageRequest = { driver_config: {} };
void [query, page, legacy, invalidOrder, configInRequest];
