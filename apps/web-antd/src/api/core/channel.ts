import type {
  ChannelInfo,
  ChannelLogLevelView,
  CommonStatus,
  IdType,
  ImportPreview,
  SetChannelLogLevelRequest,
} from '@vben/types';

import type { ChannelCreateRequest } from '#/api/generated/channel-create-request';
import type { ChannelCreateView } from '#/api/generated/channel-create-view';
import type { ChannelDetailView } from '#/api/generated/channel-detail-view';
import type { ChannelListRequest } from '#/api/generated/channel-list-request';
import type { ChannelListView } from '#/api/generated/channel-list-view';
import type { ChannelPageRequest } from '#/api/generated/channel-page-request';
import type { ChannelPageView } from '#/api/generated/channel-page-view';
import type { ChannelUpdateRequest } from '#/api/generated/channel-update-request';
import type { ChannelUpdateView } from '#/api/generated/channel-update-view';
import type { CommissioningEditRequest } from '#/api/generated/commissioning-edit-request';
import type { CommissioningEditView } from '#/api/generated/commissioning-edit-view';
import type { DeviceListRequest } from '#/api/generated/device-list-request';
import type { DeviceListView } from '#/api/generated/device-list-view';

import { requestClient } from '#/api/request';

export namespace ChannelApi {
  export const base = '/channel';
  export const list = `${base}/list`;
  export const page = `${base}/page`;
  export const deleteChannel = (id: IdType) => `${base}/${id}`;
  export const getById = (id: IdType) => `${base}/detail/${id}`;
  export const changeStatus = `${base}/change-status`;
  export const subDevices = (id: IdType) => `${base}/${id}/sub-devices`;
  export const importDevicePreview = (id: IdType) =>
    `${base}/${id}/import-device-preview`;
  export const importDeviceReview = (id: IdType) =>
    `${base}/${id}/import-device-review`;
  export const importDevicePointsPreview = (id: IdType) =>
    `${base}/${id}/import-device-points-preview`;
  export const importDevicePointsReview = (id: IdType) =>
    `${base}/${id}/import-device-points-review`;
  export const logLevel = (id: IdType) => `${base}/${id}/log-level`;
}

export async function getChannelLogLevel(id: IdType) {
  return requestClient.get<ChannelLogLevelView>(ChannelApi.logLevel(id));
}

export async function setChannelLogLevel(
  id: IdType,
  data: SetChannelLogLevelRequest,
) {
  return requestClient.put<ChannelLogLevelView>(ChannelApi.logLevel(id), data);
}

export async function clearChannelLogLevel(id: IdType) {
  return requestClient.delete<ChannelLogLevelView>(ChannelApi.logLevel(id));
}

/**
 * fetch channel page
 * @param params - Channel page params
 * @returns Promise with channel page response
 */
export async function fetchChannelPage(
  params: ChannelPageRequest,
  signal?: AbortSignal,
) {
  return requestClient.get<ChannelPageView>(ChannelApi.page, {
    params,
    signal,
  });
}

/**
 * Fetch all channels (for selectors / monitoring).
 */
export async function fetchChannelList(
  params?: ChannelListRequest,
  signal?: AbortSignal,
) {
  return requestClient.get<ChannelListView>(ChannelApi.list, {
    params,
    signal,
  });
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewCreateChannel(
  params: CommissioningEditRequest,
  data: ChannelCreateRequest,
) {
  return requestClient.post<ChannelCreateView>(ChannelApi.base, data, {
    params,
  });
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewUpdateChannel(
  params: CommissioningEditRequest,
  data: ChannelUpdateRequest,
) {
  return requestClient.put<ChannelUpdateView>(ChannelApi.base, data, {
    params,
  });
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewDeleteChannel(
  params: CommissioningEditRequest,
  id: IdType,
) {
  return requestClient.delete<CommissioningEditView>(
    ChannelApi.deleteChannel(id),
    { params },
  );
}

/**
 * get channel by id
 * @param id - Channel ID
 * @returns Promise with channel response
 */
export async function getChannelById(id: IdType, signal?: AbortSignal) {
  return requestClient.get<ChannelDetailView>(ChannelApi.getById(id), {
    signal,
  });
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewChangeChannelStatus(
  params: CommissioningEditRequest,
  id: IdType,
  status: (typeof CommonStatus)[keyof typeof CommonStatus],
) {
  return requestClient.put<CommissioningEditView>(
    ChannelApi.changeStatus,
    {
      id,
      status,
    },
    { params },
  );
}

/**
 * get sub devices by channel id
 * @param id - Channel ID
 * @returns Promise with sub devices response
 */
export async function getSubDevicesById(
  id: IdType,
  params?: DeviceListRequest,
  signal?: AbortSignal,
) {
  return requestClient.get<DeviceListView>(ChannelApi.subDevices(id), {
    params,
    signal,
  });
}

/**
 * Upload a file for sub-device import preview on a channel.
 * @param id - Channel ID
 * @param file - Upload file (xlsx)
 */
export async function importChannelDevicesPreview(id: IdType, file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<ImportPreview>(
    ChannelApi.importDevicePreview(id),
    fd,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewImportChannelDevices(
  params: CommissioningEditRequest,
  id: IdType,
  file: File,
) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<CommissioningEditView>(
    ChannelApi.importDeviceReview(id),
    fd,
    { params, headers: { 'Content-Type': 'multipart/form-data' } },
  );
}

/**
 * Upload a file for device with points import preview on a channel.
 * @param id - Channel ID
 * @param file - Upload file (xlsx)
 */
export async function importChannelDevicesPointsPreview(
  id: IdType,
  file: File,
) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<ImportPreview>(
    ChannelApi.importDevicePointsPreview(id),
    fd,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
}

/** Stage a version-bound proposal. Confirmation uses the shared publication endpoint. */
export async function reviewImportChannelDevicesPoints(
  params: CommissioningEditRequest,
  id: IdType,
  file: File,
) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<CommissioningEditView>(
    ChannelApi.importDevicePointsReview(id),
    fd,
    { params, headers: { 'Content-Type': 'multipart/form-data' } },
  );
}

/** Reapply the exact persisted revision currently visible to the operator. */
export async function activateChannel(
  id: IdType,
  expectedRevision: string,
  recovery: 'confirm' | 'reconnect',
  signal?: AbortSignal,
) {
  return requestClient.post<NonNullable<ChannelInfo['configuration']>>(
    `${ChannelApi.base}/${id}/activate`,
    { expectedRevision, recovery },
    { signal },
  );
}
