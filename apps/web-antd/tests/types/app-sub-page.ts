import type { AppSubPageRequest } from '../../src/api/generated/app-sub-page-request';
import type {
  AppSubPageRecord,
  AppSubPageView,
} from '../../src/api/generated/app-sub-page-view';

const input: AppSubPageRequest = { app_id: 42 };
const row: AppSubPageRecord = {
  id: 7,
  app_id: 42,
  all_devices: false,
  device_ids: [22, -3, 22],
  priority: -2,
};
const page: AppSubPageView = {
  records: [row],
  total: '1',
  pages: 1,
  page: 1,
  page_size: 50,
};
// @ts-expect-error App filters use snake_case on the wire.
const legacy: AppSubPageRequest = { appId: 42 };
// @ts-expect-error There is no creation time filter for subscriptions.
const inert: AppSubPageRequest = { start_time: '2026-11-01T00:00:00Z' };
// @ts-expect-error Device identifiers in a response remain signed numbers.
const wrongIds: AppSubPageRecord = { ...row, device_ids: ['22'] };
void [input, page, legacy, inert, wrongIds];
