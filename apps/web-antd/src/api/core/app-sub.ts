import type { IdType } from '@vben/types';

import type { AppSubCreateRequest } from '#/api/generated/app-sub-create-request';
import type { AppSubCreateView } from '#/api/generated/app-sub-create-view';
import type { AppSubPageRequest } from '#/api/generated/app-sub-page-request';
import type { AppSubPageView } from '#/api/generated/app-sub-page-view';
import type { AppSubUpdateRequest } from '#/api/generated/app-sub-update-request';
import type { AppSubUpdateView } from '#/api/generated/app-sub-update-view';
import type { DeviceDirectoryRequest } from '#/api/generated/device-directory-request';
import type { DeviceDirectoryView } from '#/api/generated/device-directory-view';

import { $t } from '@vben/locales';

import { requestClient } from '#/api/request';

export namespace AppSubApi {
  export const base = '/northward-sub';
  export const page = `${base}/page`;
  export const list = `${base}/list`;
  export const detail = (id: IdType) => `${base}/${id}`;
  export const deviceTree = `${base}/device-tree`;
}

export async function fetchAppSubs(appId: IdType, signal?: AbortSignal) {
  const raw = String(appId);
  const numericId = /^[+-]?\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (
    !Number.isInteger(numericId) ||
    numericId < -2_147_483_648 ||
    numericId > 2_147_483_647
  ) {
    throw new RangeError($t('common.error.unknown'));
  }
  const params: AppSubPageRequest = { app_id: numericId };
  return requestClient.get<AppSubPageView>(AppSubApi.page, { params, signal });
}

export async function createAppSub(payload: AppSubCreateRequest) {
  return requestClient.post<AppSubCreateView>(AppSubApi.base, payload);
}

export async function updateAppSub(payload: AppSubUpdateRequest) {
  return requestClient.put<AppSubUpdateView>(AppSubApi.base, payload);
}

export async function deleteAppSub(id: IdType) {
  return requestClient.delete<boolean>(AppSubApi.detail(id));
}

export async function fetchDeviceDirectory(
  params: DeviceDirectoryRequest,
  signal: AbortSignal,
) {
  return requestClient.get<DeviceDirectoryView>(AppSubApi.deviceTree, {
    params,
    signal,
  });
}
