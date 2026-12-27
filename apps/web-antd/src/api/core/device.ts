import type { CommonStatus, IdType, ImportPreview } from '@vben/types';

import type { CommissioningEditRequest } from '#/api/generated/commissioning-edit-request';
import type { CommissioningEditView } from '#/api/generated/commissioning-edit-view';
import type { DeviceCreateRequest } from '#/api/generated/device-create-request';
import type { DeviceCreateView } from '#/api/generated/device-create-view';
import type { DeviceDetailView } from '#/api/generated/device-detail-view';
import type { DevicePageRequest } from '#/api/generated/device-page-request';
import type { DevicePageView } from '#/api/generated/device-page-view';
import type { DeviceUpdateRequest } from '#/api/generated/device-update-request';
import type { DeviceUpdateView } from '#/api/generated/device-update-view';

import { requestClient } from '#/api/request';

export namespace DeviceApi {
  export const base = '/device';
  export const list = `${base}/list`;
  export const page = `${base}/page`;
  export const deleteDevice = (id: IdType) => `${base}/${id}`;
  export const getById = (id: IdType) => `${base}/detail/${id}`;
  export const changeStatus = `${base}/change-status`;
  export const batchDelete = `${base}/batch-delete`;
  export const clearByChannel = `${base}/clear`;
  export const importPointPreview = (id: IdType) =>
    `${base}/${id}/import-point-preview`;
  export const importPointReview = (id: IdType) =>
    `${base}/${id}/import-point-review`;
  export const importActionPreview = (id: IdType) =>
    `${base}/${id}/import-action-preview`;
  export const importActionReview = (id: IdType) =>
    `${base}/${id}/import-action-review`;
}

/**
 * fetch device page
 * @param params - Device page params
 * @returns Promise with device page response
 */
export async function fetchDevicePage(params: DevicePageRequest) {
  return requestClient.get<DevicePageView>(DeviceApi.page, { params });
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewCreateDevice(
  params: CommissioningEditRequest,
  data: DeviceCreateRequest,
) {
  return requestClient.post<DeviceCreateView>(DeviceApi.base, data, { params });
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewUpdateDevice(
  params: CommissioningEditRequest,
  data: DeviceUpdateRequest,
) {
  return requestClient.put<DeviceUpdateView>(DeviceApi.base, data, { params });
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewDeleteDevice(
  params: CommissioningEditRequest,
  id: IdType,
) {
  return requestClient.delete<CommissioningEditView>(
    DeviceApi.deleteDevice(id),
    { params },
  );
}

/**
 * get device by id
 * @param id - Device ID
 * @returns Promise with device response
 */
export async function getDeviceById(id: IdType) {
  return requestClient.get<DeviceDetailView>(DeviceApi.getById(id));
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewChangeDeviceStatus(
  params: CommissioningEditRequest,
  id: IdType,
  status: (typeof CommonStatus)[keyof typeof CommonStatus],
) {
  return requestClient.put<CommissioningEditView>(
    DeviceApi.changeStatus,
    {
      id,
      status,
    },
    { params },
  );
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewBatchDeleteDevice(
  params: CommissioningEditRequest,
  ids: IdType[],
) {
  return requestClient.post<CommissioningEditView>(
    DeviceApi.batchDelete,
    { ids },
    { params },
  );
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewClearDeviceByChannel(
  params: CommissioningEditRequest,
  channelId: IdType,
) {
  return requestClient.post<CommissioningEditView>(
    DeviceApi.clearByChannel,
    {
      channel_id: channelId,
    },
    { params },
  );
}

/**
 * Upload a file for device point import preview.
 * @param id - Device ID
 * @param file - Upload file (xlsx)
 */
export async function importPointPreview(id: IdType, file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<ImportPreview>(
    DeviceApi.importPointPreview(id),
    fd,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewImportPoint(
  params: CommissioningEditRequest,
  id: IdType,
  file: File,
) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<CommissioningEditView>(
    DeviceApi.importPointReview(id),
    fd,
    {
      params,
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );
}

/**
 * Upload a file for device action import preview.
 * @param id - Device ID
 * @param file - Upload file (xlsx)
 */
export async function importActionPreview(id: IdType, file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<ImportPreview>(
    DeviceApi.importActionPreview(id),
    fd,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewImportAction(
  params: CommissioningEditRequest,
  id: IdType,
  file: File,
) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<CommissioningEditView>(
    DeviceApi.importActionReview(id),
    fd,
    { params, headers: { 'Content-Type': 'multipart/form-data' } },
  );
}
