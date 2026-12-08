import type { IdType } from '@vben/types';

import type { PointCreateRequest } from '#/api/generated/point-create-request';
import type { PointCreateView } from '#/api/generated/point-create-view';
import type { PointDetailView } from '#/api/generated/point-detail-view';
import type { PointPageRequest } from '#/api/generated/point-page-request';
import type { PointPageView } from '#/api/generated/point-page-view';
import type { PointUpdateRequest } from '#/api/generated/point-update-request';
import type { PointUpdateView } from '#/api/generated/point-update-view';

import { requestClient } from '#/api/request';

export namespace PointApi {
  export const base = '/point';
  export const page = `${base}/page`;
  export const getById = (id: IdType) => `${base}/detail/${id}`;
  export const deleteById = (id: IdType) => `${base}/${id}`;
  export const batchDelete = `${base}/batch-delete`;
  export const clear = `${base}/clear`;
}

export async function fetchPointPage(params: PointPageRequest) {
  return requestClient.get<PointPageView>(PointApi.page, { params });
}

export async function createPoint(data: PointCreateRequest) {
  return requestClient.post<PointCreateView>(PointApi.base, data);
}

export async function updatePoint(data: PointUpdateRequest) {
  return requestClient.put<PointUpdateView>(PointApi.base, data);
}

export async function deletePoint(id: IdType) {
  return requestClient.delete(PointApi.deleteById(id));
}

export async function getPointById(id: IdType) {
  return requestClient.get<PointDetailView>(PointApi.getById(id));
}

export async function batchDeletePoint(ids: IdType[]) {
  return requestClient.post(PointApi.batchDelete, { ids });
}

export async function clearPointByDevice(deviceId: IdType) {
  return requestClient.post(PointApi.clear, { device_id: deviceId });
}
