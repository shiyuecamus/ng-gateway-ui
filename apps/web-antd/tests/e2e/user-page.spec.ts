import { expect } from '@playwright/test';

import { api, initializeAdmin, test } from './gateway';

test('user grid renders the real numbered management page', async ({
  gateway,
  page,
  request,
}) => {
  const { password, token } = await initializeAdmin(request, gateway);
  const username = 'user_page_browser_observer';
  await api(request, gateway, token, 'POST', '/user', {
    username,
    nickname: 'User Page Browser Observer',
    password: 'Independent browser fixture only 123',
  });
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);

  const userPage = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/user/page',
  );
  await page.goto(`${gateway.origin}/#/system/user`);
  const response = await userPage;
  expect(response.status()).toBe(200);
  const query = new URL(response.url()).searchParams;
  expect(query.get('page')).toBe('1');
  const size = Number(query.get('page_size'));
  expect(size).toBeGreaterThan(0);
  expect(size).toBeLessThanOrEqual(500);
  expect(query.has('pageSize')).toBe(false);
  const body = await response.json();
  expect(body.data.total).toMatch(/^\d+$/);
  expect(body.data.records).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ username, created_at: expect.any(String) }),
    ]),
  );
  await expect(page.getByText(username, { exact: true }).first()).toBeVisible();
});
