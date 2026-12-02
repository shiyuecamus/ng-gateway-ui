import type {
  ActionDebugRequest,
  ActionInfo,
  CommonSortRequest,
  IdType,
} from '@vben/types';

import type { ActionPageRequest } from '#/api/generated/action-page-request';
import type { ActionPageView } from '#/api/generated/action-page-view';
import type { ControlOperationView } from '#/api/generated/control-detail-view';

import { requestClient } from '#/api/request';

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

export async function createAction(data: ActionInfo) {
  return requestClient.post(ActionApi.base, data);
}

export async function updateAction(data: ActionInfo) {
  return requestClient.put(ActionApi.base, data);
}

export async function deleteAction(id: IdType) {
  return requestClient.delete(ActionApi.deleteById(id));
}

export async function getActionById(id: IdType) {
  return requestClient.get<ActionInfo>(ActionApi.getById(id));
}

export async function debugAction(id: IdType, data: ActionDebugRequest) {
  return requestClient.post<ControlOperationView>(ActionApi.debug(id), data);
}

export async function fetchActionsByDevice(
  deviceId: IdType,
  params?: CommonSortRequest,
) {
  return requestClient.get<ActionInfo[]>(ActionApi.byDevice(deviceId), {
    params,
  });
}

export async function batchDeleteAction(ids: IdType[]) {
  return requestClient.post(ActionApi.batchDelete, { ids });
}

export async function clearActionByDevice(deviceId: IdType) {
  return requestClient.post(ActionApi.clear, { deviceId });
}
