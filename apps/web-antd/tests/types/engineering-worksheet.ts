import type { EngineeringWorksheetRequest } from '../../src/api/generated/engineering-worksheet-request';
import type { EngineeringWorksheetView } from '../../src/api/generated/engineering-worksheet-view';

export const staged: EngineeringWorksheetRequest = { origin: 'draft' };
export const installed: EngineeringWorksheetRequest = { origin: 'installed' };
// @ts-expect-error An arbitrary source cannot be opened as an installed mapping.
export const invalid: EngineeringWorksheetRequest = { origin: 'snapshot' };

export function timeout(view: EngineeringWorksheetView) {
  if (view.acquisition.protocol !== 'mms') return;
  const intent = view.acquisition.mapping.points[0]?.purpose;
  if (intent?.kind !== 'control') return;
  const exact: null | string = intent.policy.selection_timeout_ms;
  // @ts-expect-error A transport form number would lose integer precision.
  intent.policy.selection_timeout_ms = 1000;
  return exact;
}
