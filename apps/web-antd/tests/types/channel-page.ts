import type { ChannelPageRequest } from '../../src/api/generated/channel-page-request';
import type {
  ChannelPageView,
  ChannelPublicationView,
  ConnectionStateView,
} from '../../src/api/generated/channel-page-view';

const request: ChannelPageRequest = {
  name: 'Boiler',
  sort_by: 'name',
  sort_order: 'asc',
};
const state: ConnectionStateView = {
  attempt: '18446744073709551615',
  backoff: { secs: '0', nanos: 20_000_000 },
  budget: { exhausted: false, remaining_hint: 3 },
  emitted_at_unix_ms: '1770000000001',
  last_failure: null,
  phase: 'Reconnecting',
  phase_entered_at_unix_ms: '1770000000000',
};
const publication: ChannelPublicationView = {
  base_revision: null,
  channel_id: 42,
  created_at: '2026-11-01T00:00:00Z',
  desired_revision: '9007199254740993',
  preview_digest: 'aa'.repeat(32),
  published_by: 'operator',
  source_digest: 'bb'.repeat(32),
};
const view: ChannelPageView = {
  page: 1,
  page_size: 50,
  pages: 0,
  records: [],
  total: '0',
};
// @ts-expect-error Only the host can project activation permission.
const forged: ChannelPageRequest = { can_activate: true };
// @ts-expect-error Channel paging has no creation-time predicate.
const inert: ChannelPageRequest = { start_time: '2026-11-01T00:00:00Z' };
// @ts-expect-error The attempt counter must be lossless decimal text.
const lossy: ConnectionStateView = { ...state, attempt: 9_007_199_254_740_994 };
void [request, publication, view, forged, inert, lossy];
