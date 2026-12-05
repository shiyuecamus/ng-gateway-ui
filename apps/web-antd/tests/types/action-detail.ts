import type { ActionDetailRequest } from '../../src/api/generated/action-detail-request';
import type { ActionDetailView } from '../../src/api/generated/action-detail-view';

export const path: ActionDetailRequest = { id: 7 };
export function key(action: ActionDetailView): string {
  return action.command;
}
