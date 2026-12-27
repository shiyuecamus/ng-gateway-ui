import type { CommissioningComparisonRequest } from '../../src/api/generated/commissioning-comparison-request';
import type { CommissioningComparisonView } from '../../src/api/generated/commissioning-comparison-view';

export const page: CommissioningComparisonRequest = {
  category: 'unseen',
  draft_rev: '9007199254740993',
  preview_id: '00000000-0000-0000-0000-000000000027',
};
export const bad: CommissioningComparisonRequest = {
  ...page,
  // @ts-expect-error Absence cannot request a destructive change.
  category: 'delete_missing',
};

export function sourceOrdinal(view: CommissioningComparisonView) {
  return view.items[0]?.source?.ordinal;
}
