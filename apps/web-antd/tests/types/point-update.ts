import type { PointUpdateRequest } from '../../src/api/generated/point-update-request';
import type { PointUpdateView } from '../../src/api/generated/point-update-view';

import { reviewed } from './commissioning-edit';

const keep: PointUpdateRequest = {
  id: 7,
  device_id: 3,
  name: 'Temperature',
  key: 'temp',
  type: 1,
  data_type: 14,
  access_mode: 0,
  transform_negate: false,
  driver_config: { register: 4 },
};
const assign: PointUpdateRequest = { ...keep, unit: 'C', transform_scale: 0 };
const clear: PointUpdateRequest = {
  ...keep,
  unit: null,
  transform_scale: null,
};
const acknowledgment: PointUpdateView = reviewed;
// @ts-expect-error The point key requires a value.
const nullKey: PointUpdateRequest = { ...keep, key: null };
// @ts-expect-error The declaration admits only supported numeric wire types.
const unknownType: PointUpdateRequest = { ...keep, data_type: 15 };
void [assign, clear, acknowledgment, nullKey, unknownType];
