import type { ActionPageRequest } from '../../src/api/generated/action-page-request';
import type { ActionPageView } from '../../src/api/generated/action-page-view';

const query: ActionPageRequest = {
  device_id: '42',
  sort_by: 'name',
  sort_order: 'desc',
  command: 'set',
};
const parameter: ActionPageView['records'][number]['inputs'][number] = {
  name: 'Threshold',
  key: 'threshold',
  data_type: 5,
  required: true,
  default_value: 12,
  max_value: 200.5,
  min_value: -1.25,
  transform_data_type: 7,
  transform_scale: 0.125,
  transform_offset: null,
  transform_negate: false,
  driver_config: { register: [5, 6] },
};
const row: ActionPageView['records'][number] = {
  id: 7,
  device_id: 42,
  name: 'Set threshold',
  command: 'set',
  target: { kind: 'parameters' },
  inputs: [parameter],
};
const page: ActionPageView = {
  records: [row],
  total: '1',
  pages: 1,
  page: 1,
  page_size: 50,
};
// @ts-expect-error The old device query field is absent.
const legacy: ActionPageRequest = { deviceId: 42 };
// @ts-expect-error Parameter arrays are output fields.
const outputInRequest: ActionPageRequest = { inputs: [] };
// @ts-expect-error Numeric totals are not part of the wire contract.
const numericTotal: ActionPageView = { ...page, total: 1 };
void [query, page, legacy, outputInRequest, numericTotal];
