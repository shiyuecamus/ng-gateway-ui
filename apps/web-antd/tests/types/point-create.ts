import type { PointCreateRequest } from '../../src/api/generated/point-create-request';
import type { PointCreateView } from '../../src/api/generated/point-create-view';

import { reviewed } from './commissioning-edit';

export const input: PointCreateRequest = {
  device_id: 4,
  key: 'temp',
  name: 'Temperature',
  type: 1,
  data_type: 5,
  access_mode: 2,
  unit: 'C',
  min_value: -12.5,
  max_value: 99,
  transform_negate: false,
  driver_config: { registerKind: 'holding' },
};
export const created: PointCreateView = reviewed;
