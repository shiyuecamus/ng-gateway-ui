import type { AppSubUpdateRequest } from '../../src/api/generated/app-sub-update-request';
import type { AppSubUpdateView } from '../../src/api/generated/app-sub-update-view';

const keep: AppSubUpdateRequest = { id: 7 };
const set: AppSubUpdateRequest = {
  id: 7,
  all_devices: false,
  device_ids: [9, 3, 9],
  priority: 0,
};
const empty: AppSubUpdateRequest = { id: 7, device_ids: [] };
const clear: AppSubUpdateRequest = { id: 7, device_ids: null };
const acknowledgment: AppSubUpdateView = true;
// @ts-expect-error A non-nullable priority can be omitted or assigned.
const nullPriority: AppSubUpdateRequest = { id: 7, priority: null };
// @ts-expect-error Updating a subscription cannot change its application.
const move: AppSubUpdateRequest = { id: 7, app_id: 42 };
void [keep, set, empty, clear, acknowledgment, nullPriority, move];
