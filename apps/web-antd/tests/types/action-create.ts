import type { ActionCreateRequest } from '../../src/api/generated/action-create-request';
import type { ActionCreateView } from '../../src/api/generated/action-create-view';

import { reviewed } from './commissioning-edit';

export const input: ActionCreateRequest = {
  device_id: 7,
  name: 'Switch',
  command: 'switch',
  target: { kind: 'parameters' },
  inputs: [
    {
      name: 'Enabled',
      key: 'on',
      data_type: 0,
      required: true,
      driver_config: { address: 3 },
    },
  ],
};
export const written: ActionCreateView = reviewed;
