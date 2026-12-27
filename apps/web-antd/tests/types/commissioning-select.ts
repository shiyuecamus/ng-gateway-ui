import type { CommissioningSelectRequest } from '../../src/api/generated/commissioning-select-request';
import type { CommissioningSelectView } from '../../src/api/generated/commissioning-select-view';

const command: CommissioningSelectRequest = {
  expected_draft_rev: '9007199254740993',
  source_id: '00000000-0000-0000-0000-000000000027',
  filter: {
    purpose: 'point',
  },
  intent: 'add',
  choice: {
    device_ref: 'A',
    offset: 0,
    unit: null,
    negate: false,
  },
};
const forged: CommissioningSelectRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningSelectView;
const limit: string = result.draft_rev;
void [command, forged, limit];

const choice: CommissioningSelectRequest = {
  expected_draft_rev: '9007199254740993',
  source_id: '00000000-0000-0000-0000-000000000027',
  ordinals: [1],
  intent: 'resolve',
  resolution: {
    start: 0,
    point_id: 33,
    preview_id: '00000000-0000-0000-0000-000000000028',
    installed: ['name'],
    proposed: ['transform_scale'],
  },
};
const injected: CommissioningSelectRequest = {
  ...command,
  // @ts-expect-error A selection cannot assert a resolved revision itself.
  choice: { device_ref: 'A', reconciled: { revision: '3' } },
};
void [choice, injected];
