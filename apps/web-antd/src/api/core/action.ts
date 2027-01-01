import type { IdType } from '@vben/types';

import type { ActionCreateRequest } from '#/api/generated/action-create-request';
import type { ActionCreateView } from '#/api/generated/action-create-view';
import type { ActionDetailView } from '#/api/generated/action-detail-view';
import type { ActionListRequest } from '#/api/generated/action-list-request';
import type { ActionListView } from '#/api/generated/action-list-view';
import type { ActionPageRequest } from '#/api/generated/action-page-request';
import type { ActionPageView } from '#/api/generated/action-page-view';
import type { ActionUpdateRequest } from '#/api/generated/action-update-request';
import type { ActionUpdateView } from '#/api/generated/action-update-view';
import type { CommissioningEditRequest } from '#/api/generated/commissioning-edit-request';
import type { CommissioningEditView } from '#/api/generated/commissioning-edit-view';

import { requestClient } from '#/api/request';
import { readExactResponse, stringifyExact } from '#/shared/scalar';

import { actionForm } from './action-configuration';

export namespace ActionApi {
  export const base = '/action';
  export const page = `${base}/page`;
  export const getById = (id: IdType) => `${base}/detail/${id}`;
  export const deleteById = (id: IdType) => `${base}/${id}`;
  export const byDevice = (deviceId: IdType) => `${base}/by-device/${deviceId}`;
  export const batchDelete = `${base}/batch-delete`;
  export const clear = `${base}/clear`;
}

export async function fetchActionPage(
  params: ActionPageRequest,
  signal?: AbortSignal,
) {
  return requestClient.get<ActionPageView>(ActionApi.page, {
    params,
    signal,
    transformResponse: readExactResponse,
  });
}

export async function reviewCreateAction(
  params: CommissioningEditRequest,
  data: ActionCreateRequest,
) {
  return requestClient.post<ActionCreateView>(
    ActionApi.base,
    stringifyExact(data),
    { params, headers: { 'Content-Type': 'application/json' } },
  );
}

export async function reviewUpdateAction(
  params: CommissioningEditRequest,
  data: ActionUpdateRequest,
) {
  return requestClient.put<ActionUpdateView>(
    ActionApi.base,
    stringifyExact(data),
    { params, headers: { 'Content-Type': 'application/json' } },
  );
}

export async function reviewDeleteAction(
  params: CommissioningEditRequest,
  id: IdType,
) {
  return requestClient.delete<CommissioningEditView>(ActionApi.deleteById(id), {
    params,
  });
}

export async function getActionById(id: IdType, signal?: AbortSignal) {
  return actionForm(
    await requestClient.get<ActionDetailView>(ActionApi.getById(id), {
      signal,
      transformResponse: readExactResponse,
    }),
  );
}

export async function fetchActionsByDevice(
  deviceId: IdType,
  params?: ActionListRequest,
) {
  const actions = await requestClient.get<ActionListView>(
    ActionApi.byDevice(deviceId),
    { params, transformResponse: readExactResponse },
  );
  return actions.map((record) => actionForm(record));
}

export async function reviewBatchDeleteAction(
  params: CommissioningEditRequest,
  ids: IdType[],
) {
  return requestClient.post<CommissioningEditView>(
    ActionApi.batchDelete,
    { ids },
    { params },
  );
}

export async function reviewClearActionByDevice(
  params: CommissioningEditRequest,
  deviceId: IdType,
) {
  return requestClient.post<CommissioningEditView>(
    ActionApi.clear,
    { device_id: deviceId },
    { params },
  );
}
