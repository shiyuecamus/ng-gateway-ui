import type { Router, RouteRecordRaw } from 'vue-router';

import type {
  ComponentRecordType,
  GenerateMenuAndRoutesOptions,
} from '@vben/types';

import { generateAccessible } from '@vben/access';
import { preferences } from '@vben/preferences';
import { useTabbarStore } from '@vben/stores';
import { traverseTreeValues } from '@vben/utils';

import { message } from 'ant-design-vue';

import { getAccessableMenus } from '#/api';
import { BasicLayout, IFrameView } from '#/layouts';
import { $t } from '#/locales';

const forbiddenComponent = () => import('#/views/_core/fallback/forbidden.vue');

/** Resolve saved locations against this session, never the old tab metadata. */
export function restoreAuthorizedTabs(
  router: Router,
  routes: RouteRecordRaw[],
) {
  const names = new Set(traverseTreeValues(routes, (item) => item.name));
  const tabs = useTabbarStore();
  const previous = Array.isArray(tabs.tabs) ? tabs.tabs : [];
  tabs.tabs = [];
  for (const tab of previous) {
    const path = tab?.fullPath;
    if (
      typeof path !== 'string' ||
      !path.startsWith('/') ||
      path.startsWith('//') ||
      path.includes('\\')
    )
      continue;
    const resolved = router.resolve(path);
    if (
      resolved.name &&
      names.has(resolved.name) &&
      !resolved.meta.iframeSrc &&
      !resolved.meta.link
    ) {
      tabs.addTab({ ...resolved, name: resolved.name });
    }
  }
}

async function generateAccess(options: GenerateMenuAndRoutesOptions) {
  const pageMap: ComponentRecordType = import.meta.glob([
    '../views/**/*.vue',
    '!../views/_core/about/**',
    '!../views/demos/**',
  ]);

  const layoutMap: ComponentRecordType = {
    BasicLayout,
    IFrameView,
  };

  const access = await generateAccessible(preferences.app.accessMode, {
    ...options,
    fetchMenuListAsync: async () => {
      message.loading({
        content: `${$t('common.loadingMenu')}...`,
        duration: 1.5,
      });
      const routes = await getAccessableMenus();
      // Step changes must preserve the owner of the single temporary session.
      const pending = [...routes];
      while (pending.length > 0) {
        const item = pending.pop();
        if (!item) break;
        if (item.path === '/southward/commissioning' && item.meta) {
          item.meta.fullPathKey = false;
        }
        if (item.children) pending.push(...item.children);
      }
      return routes;
    },
    // 可以指定没有权限跳转403页面
    forbiddenComponent,
    // 如果 route.meta.menuVisibleWithForbidden = true
    layoutMap,
    pageMap,
  });
  restoreAuthorizedTabs(options.router, access.accessibleRoutes);
  return access;
}

export { generateAccess };
