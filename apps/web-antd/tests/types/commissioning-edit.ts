import type { CommissioningEditRequest } from '../../src/api/generated/commissioning-edit-request';
import type { CommissioningEditView } from '../../src/api/generated/commissioning-edit-view';

export const query: CommissioningEditRequest = {
  request_id: '00000000-0000-0000-0000-000000000027',
  expected: '1@9007199254740993',
};
const rows = { added: 1, changed: 0, removed: 0, retained: 500 };
export const reviewed: CommissioningEditView = {
  storage: {
    permanent_growth: '1297',
    permanent_after: '24075',
    projected: '24075',
    ceiling: '24576',
    onboarding_reserve: '4096',
    editing_reserve: '4096',
    remaining: '501',
    shortfall: '0',
    fits: true,
  },
  draft_id: '00000000-0000-0000-0000-000000000012',
  draft_rev: '1',
  preview_id: '00000000-0000-0000-0000-000000000013',
  preview_digest: 'ab'.repeat(32),
  expires_ms: '2000000000000',
  control_targets: 0,
  retired_grants: 0,
  stale_feedback: 0,
  applications: [4],
  channels: [
    {
      channel_id: 1,
      name: 'C1',
      expected: '9007199254740993',
      target: '9007199254740994',
      applied: '9007199254740993',
      activation: 'in_session',
      verification_points: 1,
      devices: { ...rows, added: 0, retained: 1 },
      points: rows,
      actions: { ...rows, added: 0, retained: 0 },
    },
  ],
  reconnect_channels: [],
};
// @ts-expect-error An edit must specify the scope that was originally read.
const missing: CommissioningEditRequest = { request_id: query.request_id };
// @ts-expect-error A proposal must include the confirmation identity.
const legacy: CommissioningEditView = true;
// @ts-expect-error The selected verification population is an integer count.
const textCount: CommissioningEditView['channels'][number]['verification_points'] =
  '1';
// @ts-expect-error Receipt storage amounts are exact decimal strings.
const rounded: CommissioningEditView['storage']['projected'] = 24_075;
void [missing, legacy, textCount, rounded];
