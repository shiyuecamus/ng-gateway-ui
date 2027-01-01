import type { Page } from '@playwright/test';

import type { Gateway } from './gateway';

import { expect } from '@playwright/test';

export async function enterWorkspace(
  page: Page,
  gateway: Gateway,
  password: string,
) {
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);
  await page.goto(`${gateway.origin}/#/southward/commissioning`);
  await expect(page.getByTestId('start-commissioning')).toBeVisible();
}

export async function confirmPopover(page: Page) {
  const popup = page.locator('.ant-popover:visible');
  await popup.locator('button.ant-btn-primary').click();
  await expect(popup).toHaveCount(0);
}

export async function selectOption(page: Page, label: string) {
  const list = page.locator('.ant-select-dropdown:visible');
  await list
    .locator('.ant-select-item-option')
    .getByText(label, { exact: true })
    .click();
  await expect(list).toHaveCount(0);
}

export async function addDevice(
  page: Page,
  name: string,
  kind: string,
  ca?: number,
) {
  await page.getByTestId('device-name').fill(name);
  await page.getByLabel('设备类型', { exact: true }).fill(kind);
  if (ca)
    await page.getByLabel('公共地址 CA', { exact: true }).fill(String(ca));
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      response.url().includes('/commissioning/drafts/'),
  );
  await page.getByTestId('add-device').click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(200);
  await expect(
    page
      .getByRole('button')
      .filter({ has: page.getByText(name, { exact: true }) }),
  ).toBeVisible();
}

export async function openIecDraft(
  page: Page,
  gateway: Gateway,
  channel?: number,
) {
  const path = `${gateway.origin}/#/southward/commissioning`;
  await page.goto(channel ? `${path}?channel_id=${channel}` : path);
  await expect(page.getByTestId('start-commissioning')).toBeVisible();
  if (!channel) await page.getByTestId('protocol-iec61850').click();
  await expect(page.getByTestId('protocol-iec61850')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByTestId('create-draft').click();
  if (channel) await page.getByTestId('step-engineering').click();
  const editor = page.getByTestId('iec-engineering');
  await expect(editor).toBeVisible();
  // An uploader remains in the DOM while the service status is pending.
  // Require keyboard activation before a test can choose a local file.
  await expect(
    editor.getByRole('button', { name: '上传工程文件', exact: true }),
  ).toHaveJSProperty('tabIndex', 0);
  return editor;
}
