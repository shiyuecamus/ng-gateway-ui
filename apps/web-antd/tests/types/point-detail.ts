import type { PointDetailRequest } from '../../src/api/generated/point-detail-request';
import type { PointDetailView } from '../../src/api/generated/point-detail-view';

export const path: PointDetailRequest = { id: 4 };
export function range(point: PointDetailView) {
  return [point.min_value, point.max_value, point.transform_scale];
}
