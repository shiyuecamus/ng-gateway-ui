import { expect } from '@playwright/test';

import { api, initializeAdmin, test } from './gateway';

test('enabled and assigned menus expose the installed tree', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  for (const path of ['/menu/all', '/menu/accessable']) {
    const menu = await api(request, gateway, token, 'GET', path);
    expect(menu).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: '/home' }),
        expect.objectContaining({
          path: '/system',
          children: expect.arrayContaining([
            expect.objectContaining({ path: '/system/user' }),
          ]),
        }),
      ]),
    );
  }
});
