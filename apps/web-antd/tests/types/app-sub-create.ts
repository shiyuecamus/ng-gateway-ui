import type { AppSubCreateRequest } from '../../src/api/generated/app-sub-create-request';
import type { AppSubCreateView } from '../../src/api/generated/app-sub-create-view';

const selected: AppSubCreateRequest = {
  all_devices: false,
  app_id: 17,
  device_ids: [9, 3],
  priority: -7,
};
const all: AppSubCreateRequest = { all_devices: true, app_id: 17, priority: 0 };
const created: AppSubCreateView = true;
// @ts-expect-error Only the management wire field selects the owning app.
const misspelled: AppSubCreateRequest = { ...all, appId: 17 };
void [selected, all, created, misspelled];
