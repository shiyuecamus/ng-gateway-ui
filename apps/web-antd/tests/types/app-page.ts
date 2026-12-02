import type { AppPageRequest } from '../../src/api/generated/app-page-request';
import type {
  AppPageView,
  AppQueuePolicyView,
} from '../../src/api/generated/app-page-view';

const request: AppPageRequest = {
  page_size: '500',
  plugin_id: 12,
  start_time: '2026-11-01T00:00:00.125Z',
  end_time: '2026-11-01T00:00:00.125Z',
};
const queue: AppQueuePolicyView = {
  block_duration: '300',
  buffer_capacity: 24,
  buffer_enabled: true,
  buffer_expire_ms: '45000',
  capacity: 96,
  delivery_max_in_flight: 14,
  delivery_max_payload_bytes: '32000',
  delivery_retry_ms: '50',
  delivery_timeout_ms: '500',
  drop_policy: 1,
  latest_capacity: 100,
  latest_max_bytes: '9007199254740993',
  reply_capacity: 7,
  reply_max_bytes: '18446744073709551615',
  reply_max_in_flight: 2,
};
const view: AppPageView = {
  page: 1,
  page_size: 50,
  pages: 0,
  records: [],
  total: '0',
};
// @ts-expect-error The plugin filter uses its transport spelling.
const legacy: AppPageRequest = { pluginId: 12 };
// @ts-expect-error Queue policy is available only in the response.
const policyInput: AppPageRequest = { queue_policy: queue };
// @ts-expect-error Reply-byte limits must be lossless decimal text.
const lossy: AppQueuePolicyView = { ...queue, reply_max_bytes: 100 };
void [request, view, legacy, policyInput, lossy];
