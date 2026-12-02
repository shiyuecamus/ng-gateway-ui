import type {
  ChannelInfo,
  ChannelLogLevelView,
  CommitResult,
  CommonSortRequest,
  CommonStatus,
  DeviceInfo,
  IdType,
  ImportPreview,
  SetChannelLogLevelRequest,
} from '@vben/types';

import type { ChannelPageRequest } from '#/api/generated/channel-page-request';
import type { ChannelPageView } from '#/api/generated/channel-page-view';
import type { ChannelUpdateRequest } from '#/api/generated/channel-update-request';
import type { ChannelUpdateView } from '#/api/generated/channel-update-view';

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
  export const importDeviceCommit = (id: IdType) =>
    `${base}/${id}/import-device-commit`;
  export const importDevicePointsPreview = (id: IdType) =>
    `${base}/${id}/import-device-points-preview`;
  export const importDevicePointsCommit = (id: IdType) =>
    `${base}/${id}/import-device-points-commit`;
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
  params?: CommonSortRequest,
  signal?: AbortSignal,
) {
  return requestClient.get<ChannelInfo[]>(ChannelApi.list, { params, signal });
}

/**
 * create channel
 * @param data - Channel data
 * @returns Promise with create channel response
 */
export async function createChannel(data: ChannelInfo) {
  return requestClient.post(ChannelApi.base, data);
}

/**
 * update channel
 * @param data - Channel data
 * @returns Promise with update channel response
 */
export async function updateChannel(data: ChannelUpdateRequest) {
  return requestClient.put<ChannelUpdateView>(ChannelApi.base, data);
}

/**
 * delete channel
 * @param id - Channel ID
 * @returns Promise with delete response
 */
export async function deleteChannel(id: IdType) {
  return requestClient.delete(ChannelApi.deleteChannel(id));
}

/**
 * get channel by id
 * @param id - Channel ID
 * @returns Promise with channel response
 */
export async function getChannelById(id: IdType, signal?: AbortSignal) {
  return requestClient.get<ChannelInfo>(ChannelApi.getById(id), { signal });
}

/**
 * change channel status
 * @param id - Channel ID
 * @param status - Channel status
 * @returns Promise with change status response
 */
export async function changeChannelStatus(
  id: IdType,
  status: (typeof CommonStatus)[keyof typeof CommonStatus],
) {
  return requestClient.put(ChannelApi.changeStatus, {
    id,
    status,
  });
}

/**
 * get sub devices by channel id
 * @param id - Channel ID
 * @returns Promise with sub devices response
 */
export async function getSubDevicesById(
  id: IdType,
  params?: CommonSortRequest,
) {
  return requestClient.get<DeviceInfo[]>(ChannelApi.subDevices(id), { params });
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

/**
 * Commit sub-device import for a channel.
 * @param id - Channel ID
 * @param file - Upload file (xlsx)
 */
export async function importChannelDevicesCommit(id: IdType, file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<CommitResult>(
    ChannelApi.importDeviceCommit(id),
    fd,
    { headers: { 'Content-Type': 'multipart/form-data' } },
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

/**
 * Commit device with points import for a channel.
 * @param id - Channel ID
 * @param file - Upload file (xlsx)
 */
export async function importChannelDevicesPointsCommit(id: IdType, file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return requestClient.post<CommitResult>(
    ChannelApi.importDevicePointsCommit(id),
    fd,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
}

/** Reapply the exact persisted revision currently visible to the operator. */
export async function activateChannel(
  id: IdType,
  expectedRevision: string,
  signal?: AbortSignal,
) {
  return requestClient.post<NonNullable<ChannelInfo['configuration']>>(
    `${ChannelApi.base}/${id}/activate`,
    { expectedRevision },
    { signal },
  );
}
