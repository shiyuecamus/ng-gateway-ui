import type { ActionListRequest } from '../../src/api/generated/action-list-request';
import type { ActionListView } from '../../src/api/generated/action-list-view';

export const query: ActionListRequest = { sort_by: 'name', sort_order: 'asc' };
export function names(actions: ActionListView): string[] {
  return actions.map(({ name }) => name);
}
