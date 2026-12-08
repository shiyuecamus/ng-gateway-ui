import type { ActionDebugRequest, IdType } from '@vben/types';

import type { ActionCreateRequest } from '#/api/generated/action-create-request';
import type { ActionCreateView } from '#/api/generated/action-create-view';
import type { ActionDetailView } from '#/api/generated/action-detail-view';
import type { ActionListRequest } from '#/api/generated/action-list-request';
import type { ActionListView } from '#/api/generated/action-list-view';
import type { ActionPageRequest } from '#/api/generated/action-page-request';
import type { ActionPageView } from '#/api/generated/action-page-view';
import type { ActionUpdateRequest } from '#/api/generated/action-update-request';
import type { ActionUpdateView } from '#/api/generated/action-update-view';
import type { ControlOperationView } from '#/api/generated/control-detail-view';

import { requestClient } from '#/api/request';

import { actionForm } from './action-configuration';

export namespace ActionApi {
  export const base = '/action';
  export const page = `${base}/page`;
  export const getById = (id: IdType) => `${base}/detail/${id}`;
  export const deleteById = (id: IdType) => `${base}/${id}`;
  export const debug = (id: IdType) => `${base}/${id}/debug`;
  export const byDevice = (deviceId: IdType) => `${base}/by-device/${deviceId}`;
  export const batchDelete = `${base}/batch-delete`;
  export const clear = `${base}/clear`;
}

export async function fetchActionPage(params: ActionPageRequest) {
  return requestClient.get<ActionPageView>(ActionApi.page, { params });
}

export async function createAction(data: ActionCreateRequest) {
  return requestClient.post<ActionCreateView>(ActionApi.base, data);
}

export async function updateAction(data: ActionUpdateRequest) {
  return requestClient.put<ActionUpdateView>(ActionApi.base, data);
}

export async function deleteAction(id: IdType) {
  return requestClient.delete(ActionApi.deleteById(id));
}

export async function getActionById(id: IdType) {
  return actionForm(
    await requestClient.get<ActionDetailView>(ActionApi.getById(id)),
  );
}

export async function debugAction(id: IdType, data: ActionDebugRequest) {
  return requestClient.post<ControlOperationView>(ActionApi.debug(id), data);
}

export async function fetchActionsByDevice(
  deviceId: IdType,
  params?: ActionListRequest,
) {
  const actions = await requestClient.get<ActionListView>(
    ActionApi.byDevice(deviceId),
    { params },
  );
  return actions.map((record) => actionForm(record));
}

export async function batchDeleteAction(ids: IdType[]) {
  return requestClient.post(ActionApi.batchDelete, { ids });
}

export async function clearActionByDevice(deviceId: IdType) {
  return requestClient.post(ActionApi.clear, { device_id: deviceId });
}
