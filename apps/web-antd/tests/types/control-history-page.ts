import type { ControlHistoryPageRequest } from '../../src/api/generated/control-history-page-request';
import type {
  ControlHistoryPageView,
  ControlHistoryRecord,
} from '../../src/api/generated/control-history-page-view';

const cursor = 'a'.repeat(66);
const request: ControlHistoryPageRequest = {
  audience: 'mine',
  cursor,
  device_id: 42,
  limit: 1,
  unresolved_only: true,
};
const record: ControlHistoryRecord = {
  authority_id: '9ae19bf8-5672-4c0a-84db-45b7b2187cce',
  channel_id: 1,
  created_at: '2026-09-23T07:00:00.123456789Z',
  device_id: 42,
  operation_id: 'e9e40fa1-27c2-4161-ae14-34038ccd899e',
  principal: 'user:1',
  record_sequence: '9007199254740993',
  scope: 'http:point-write',
  state: 'indeterminate',
  updated_at: '2026-09-23T07:00:01Z',
};
const view: ControlHistoryPageView = { items: [record], next_cursor: null };
// @ts-expect-error The previous sequence parameter has been removed.
const retired: ControlHistoryPageRequest = { beforeSequence: '1' };
// @ts-expect-error The record sequence must retain its full decimal precision.
const lossy: ControlHistoryRecord = { ...record, record_sequence: 1 };
void [request, view, retired, lossy];
