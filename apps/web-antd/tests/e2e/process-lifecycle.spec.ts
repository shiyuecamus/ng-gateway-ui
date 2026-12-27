import type { LifecycleView } from '../../src/api/generated/lifecycle-view';

import { expect } from '@playwright/test';

import { initializeAdmin, test } from './gateway';

test('operator diagnostics distinguish a clean shutdown from a killed installation run', async ({
  gateway,
  page,
  request,
}) => {
  const { password } = await initializeAdmin(request, gateway);
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);
  const region = page.getByRole('region', { name: '进程生命周期' });

  async function inspect() {
    await page.goto(`${gateway.origin}/#/maintenance/resource-quotas`);
    await page.reload();
    const response = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/system/lifecycle' && r.ok(),
    );
    await page.getByRole('tab', { name: '拒绝诊断' }).click();
    const reply = await response;
    const { data } = (await reply.json()) as { data: LifecycleView };
    expect(data.phase).toBe('ready');
    expect(data.live && data.persistence_ready && data.management_ready).toBe(
      true,
    );
    expect(BigInt(data.managed_bytes_used)).toBeGreaterThan(0n);
    expect(BigInt(data.managed_bytes_limit)).toBeGreaterThanOrEqual(
      BigInt(data.managed_bytes_used),
    );
    if (!data.run_id)
      throw new Error('Ready process has no installed run identity');
    await expect(region).toContainText(data.run_id);
    await expect(region).toContainText(data.managed_bytes_limit);
    expect(BigInt(data.driver_model_bytes_limit)).toBeGreaterThan(0n);
    expect(BigInt(data.driver_model_bytes_limit)).toBeLessThanOrEqual(
      BigInt(data.managed_bytes_limit),
    );
    expect(BigInt(data.driver_model_bytes_used)).toBeLessThanOrEqual(
      BigInt(data.driver_model_bytes_limit),
    );
    await expect(region.getByTestId('charged-driver-models')).toHaveText(
      `${data.driver_model_bytes_used} / ${data.driver_model_bytes_limit} B`,
    );
    for (const role of [
      'HTTP 服务',
      '遥测转发',
      '北向事件接收',
      '日志级别回收',
    ])
      await expect(region).toContainText(role);
    return data.run_id;
  }

  const first = await inspect();
  await expect(region).toContainText('首次运行');
  await gateway.restart();
  const second = await inspect();
  expect(second).not.toBe(first);
  await expect(region).toContainText(first);
  await expect(region).toContainText('正常结束');
  await expect(region).toContainText('代理确认 0');
  await gateway.restartAfterCrash();
  expect(await inspect()).not.toBe(second);
  await expect(region).toContainText(second);
  await expect(region).toContainText('退出未确认');
});
