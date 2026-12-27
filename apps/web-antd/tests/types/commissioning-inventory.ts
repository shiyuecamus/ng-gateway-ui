import type { CommissioningEntriesRequest } from '../../src/api/generated/commissioning-entries-request';
import type { CommissioningInventoryRequest } from '../../src/api/generated/commissioning-inventory-request';
import type { CommissioningInventoryView } from '../../src/api/generated/commissioning-inventory-view';
import type { CommissioningSelectRequest } from '../../src/api/generated/commissioning-select-request';

export const request: CommissioningInventoryRequest = {
  source_id: '00000000-0000-0000-0000-000000000027',
  expected_draft_rev: '9007199254740993',
  device_ref: 'rtu',
};

export function partition(scope: CommissioningInventoryView) {
  const filter = {
    inventory_id: scope.inventory_id,
    disposition: 'new' as const,
  };
  const query: CommissioningEntriesRequest = {
    draft_rev: scope.draft_rev,
    source_id: scope.source_id,
    ...filter,
  };
  const select: CommissioningSelectRequest = {
    source_id: scope.source_id,
    expected_draft_rev: scope.draft_rev,
    filter,
    intent: 'add',
    choice: { device_ref: 'rtu' },
  };
  const invalid: CommissioningEntriesRequest = {
    ...query,
    // @ts-expect-error A directory cannot manufacture verification.
    disposition: 'verified',
  };
  return [select, query, invalid];
}
