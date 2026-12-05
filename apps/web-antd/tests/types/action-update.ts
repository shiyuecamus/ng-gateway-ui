import type { ActionUpdateRequest } from '../../src/api/generated/action-update-request';
import type { ActionUpdateView } from '../../src/api/generated/action-update-view';

export const input: ActionUpdateRequest = {
  id: 8,
  device_id: 7,
  name: 'Switch',
  command: 'switch',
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
export const written: ActionUpdateView = true;
