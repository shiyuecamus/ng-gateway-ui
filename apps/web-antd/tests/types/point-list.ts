import type { PointListRequest } from '../../src/api/generated/point-list-request';
import type { PointListView } from '../../src/api/generated/point-list-view';

export const request: PointListRequest = null;
export function identifiers(points: PointListView): number[] {
  return points.map(({ id }) => id);
}
