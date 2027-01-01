import type { IdType } from '@vben/types';

import type { CommissioningEditRequest } from '#/api/generated/commissioning-edit-request';
import type { CommissioningEditView } from '#/api/generated/commissioning-edit-view';
import type { PointCreateRequest } from '#/api/generated/point-create-request';
import type { PointCreateView } from '#/api/generated/point-create-view';
import type { PointDetailView } from '#/api/generated/point-detail-view';
import type { PointPageRequest } from '#/api/generated/point-page-request';
import type { PointPageView } from '#/api/generated/point-page-view';
import type { PointUpdateRequest } from '#/api/generated/point-update-request';
import type { PointUpdateView } from '#/api/generated/point-update-view';

import { requestClient } from '#/api/request';
import { readExactResponse, stringifyExact } from '#/shared/scalar';

export namespace PointApi {
  export const base = '/point';
  export const page = `${base}/page`;
  export const getById = (id: IdType) => `${base}/detail/${id}`;
  export const deleteById = (id: IdType) => `${base}/${id}`;
  export const batchDelete = `${base}/batch-delete`;
  export const clear = `${base}/clear`;
}

export async function fetchPointPage(
  params: PointPageRequest,
  signal?: AbortSignal,
) {
  return requestClient.get<PointPageView>(PointApi.page, {
    params,
    signal,
    transformResponse: readExactResponse,
  });
}

export async function reviewCreatePoint(
  params: CommissioningEditRequest,
  data: PointCreateRequest,
) {
  return requestClient.post<PointCreateView>(
    PointApi.base,
    stringifyExact(data),
    { params, headers: { 'Content-Type': 'application/json' } },
  );
}

export async function reviewUpdatePoint(
  params: CommissioningEditRequest,
  data: PointUpdateRequest,
) {
  return requestClient.put<PointUpdateView>(
    PointApi.base,
    stringifyExact(data),
    { params, headers: { 'Content-Type': 'application/json' } },
  );
}

export async function reviewDeletePoint(
  params: CommissioningEditRequest,
  id: IdType,
) {
  return requestClient.delete<CommissioningEditView>(PointApi.deleteById(id), {
    params,
  });
}

export async function getPointById(id: IdType, signal?: AbortSignal) {
  return requestClient.get<PointDetailView>(PointApi.getById(id), {
    signal,
    transformResponse: readExactResponse,
  });
}

export async function reviewBatchDeletePoint(
  params: CommissioningEditRequest,
  ids: IdType[],
) {
  return requestClient.post<CommissioningEditView>(
    PointApi.batchDelete,
    { ids },
    { params },
  );
}

export async function reviewClearPointByDevice(
  params: CommissioningEditRequest,
  deviceId: IdType,
) {
  return requestClient.post<CommissioningEditView>(
    PointApi.clear,
    { device_id: deviceId },
    { params },
  );
}
