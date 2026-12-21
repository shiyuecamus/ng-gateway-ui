import type { RouteRecordStringComponent } from '@vben/types';

import { requestClient } from '#/api/request';
import { prepareMenuIcons } from '#/shared/icons/catalog';

export namespace MenuApi {
  export const base = '/menu';
  export const all = `${base}/all`;
  export const accessable = `${base}/accessable`;
}

/**
 * 获取用户所有菜单
 */
export async function getAllMenusApi() {
  return prepareMenuIcons(
    await requestClient.get<RouteRecordStringComponent[]>(MenuApi.all),
  );
}

/**
 * 获取用户所有可访问菜单
 */
export async function getAccessableMenus() {
  return prepareMenuIcons(
    await requestClient.get<RouteRecordStringComponent[]>(MenuApi.accessable),
  );
}
