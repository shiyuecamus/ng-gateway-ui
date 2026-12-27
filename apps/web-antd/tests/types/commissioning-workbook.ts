import type { CommissioningWorkbookRequest } from '../../src/api/generated/commissioning-workbook-request';
import type { CommissioningWorkbookView } from '../../src/api/generated/commissioning-workbook-view';

export const original: CommissioningWorkbookRequest = {
  expected_draft_rev: '9007199254740993',
  label: 'Plant 2',
};
export const forgery: CommissioningWorkbookRequest = {
  ...original,
  // @ts-expect-error An XLSX file is an input, not proof that its points were observed.
  reported_success: true,
};
export function next(view: CommissioningWorkbookView): string {
  return view.draft_rev;
}
