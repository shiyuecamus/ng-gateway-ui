import type {
  NetworkInterfaceDetail,
  NetworkInterfaceSummary,
} from '@vben/types';

import { expect } from '@playwright/test';

import { initializeAdmin, test } from './gateway';

test('operator reads native interfaces and details in the network page', async ({
  gateway,
  page,
  request,
}) => {
  const { password } = await initializeAdmin(request, gateway);
  const writes: string[] = [];
  page.on('request', (outgoing) => {
    const path = new URL(outgoing.url()).pathname;
    if (path.startsWith('/api/network/') && outgoing.method() !== 'GET')
      writes.push(`${outgoing.method()} ${path}`);
  });
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);

  const received = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/network/interfaces' &&
      response.request().method() === 'GET' &&
      response.ok(),
  );
  await page.goto(`${gateway.origin}/#/maintenance/network`);
  const listResponse = await received;
  const { data: interfaces } = (await listResponse.json()) as {
    data: NetworkInterfaceSummary[];
  };
  const cards = page.locator('.interface-card');
  await expect(cards).toHaveCount(interfaces.length);
  const first = interfaces[0];
  if (first) {
    await expect(cards.first()).toContainText(first.display_name || first.name);
    const detail = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/network/interfaces/${encodeURIComponent(first.name)}` &&
        response.request().method() === 'GET' &&
        response.ok(),
    );
    await cards.first().click();
    const detailResponse = await detail;
    const { data } = (await detailResponse.json()) as {
      data: NetworkInterfaceDetail;
    };
    expect(data.name).toBe(first.name);
    expect(data.link_state).toBe(first.link_state);
    await expect(
      page.getByRole('row', { name: `接口名称 ${first.name}`, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('row', { name: `状态 ${data.link_state}`, exact: true }),
    ).toBeVisible();
  }
  expect(writes).toEqual([]);
});
