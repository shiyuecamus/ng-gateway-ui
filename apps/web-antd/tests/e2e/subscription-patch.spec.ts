import type { AppSubPageView } from '../../src/api/generated/app-sub-page-view';
import type { AppSubUpdateRequest } from '../../src/api/generated/app-sub-update-request';

import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import { api, initializeAdmin, test } from './gateway';

function seedDisabledApp(database: DatabaseSync) {
  database.exec(
    'PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE',
  );
  database
    .prepare(
      "INSERT INTO plugin(id,name,plugin_type,source,version,boot_contract,sdk_version,os_type,os_arch,size,path,checksum,metadata) VALUES(1001,'fixture','fixture',0,'1.0.0','boot','0.0.0-boot',2,1,1,'/fixture/plugin',?,'{}')",
    )
    .run('a'.repeat(64));
  database
    .prepare(
      "INSERT INTO app(id,plugin_id,name,config,retry_policy,queue_policy,status,desired_revision,applied_revision,configuration_state) VALUES(1001,1001,'Subscription patch fixture','{}','{}',?,1,1,1,'disabled')",
    )
    .run(
      JSON.stringify({
        latestCapacity: 10_000,
        latestMaxBytes: 32 * 1024 * 1024,
        deliveryMaxInFlight: 16,
        deliveryMaxPayloadBytes: 256 * 1024,
        deliveryTimeoutMs: 30_000,
        deliveryRetryMs: 1000,
      }),
    );
  expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  database.exec('COMMIT');
}

test('disabled app subscriptions persist edits and explicit clearing', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  expect(basename(gateway.directory)).toMatch(/^ng-auth-browser-/);
  await expect
    .poll(async () => {
      const log = await readFile(
        resolve(gateway.directory, 'gateway.log'),
        'utf8',
      );
      return log.includes('actix_server::builder: starting 2 workers');
    })
    .toBe(true);
  const database = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
  );
  try {
    seedDisabledApp(database);
    const headers = {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${token}`,
      Origin: gateway.origin,
    };
    const subscriptionUrl = `${gateway.origin}/api/northward-sub`;
    const created = await request.post(subscriptionUrl, {
      headers,
      data: {
        app_id: 1001,
        all_devices: true,
        device_ids: [22, -3, 22],
        priority: 7,
      },
    });
    const creation = await created.json();
    expect(created.status(), creation.message).toBe(200);
    expect(creation.data, creation.message).toBe(true);
    const before: AppSubPageView = await api(
      request,
      gateway,
      token,
      'GET',
      '/northward-sub/page?app_id=1001',
    );
    const id = before.records.at(0)?.id;
    if (id === undefined) throw new Error('The created subscription is absent');

    const patches: {
      deviceIds: null | number[];
      request: AppSubUpdateRequest;
    }[] = [
      {
        request: { id, all_devices: false, priority: 0 },
        deviceIds: [22, -3, 22],
      },
      {
        request: { id, device_ids: [9, 3, 9] },
        deviceIds: [9, 3, 9],
      },
      { request: { id, device_ids: [] }, deviceIds: [] },
      { request: { id, device_ids: null }, deviceIds: null },
      { request: { id }, deviceIds: null },
    ];
    for (const patch of patches) {
      const response = await request.put(subscriptionUrl, {
        data: patch.request,
        headers,
      });
      const acknowledgment = await response.json();
      expect(response.status(), acknowledgment.message).toBe(200);
      expect(acknowledgment.data, acknowledgment.message).toBe(true);
      const subscriptions: AppSubPageView = await api(
        request,
        gateway,
        token,
        'GET',
        '/northward-sub/page?app_id=1001',
      );
      expect(subscriptions.records).toEqual([
        {
          id,
          app_id: 1001,
          all_devices: false,
          device_ids: patch.deviceIds,
          priority: 0,
        },
      ]);
      const row = database
        .prepare(
          'SELECT all_devices, device_ids, priority FROM app_sub WHERE id=?',
        )
        .get(id);
      expect(row?.all_devices).toBe(0);
      expect(row?.device_ids).toBe(
        patch.deviceIds === null ? null : JSON.stringify(patch.deviceIds),
      );
      expect(row?.priority).toBe(0);
    }
  } finally {
    database.close();
  }
});

test('the application grid deletes the inspected SQLite revision', async ({
  gateway,
  page,
  request,
}) => {
  const { password } = await initializeAdmin(request, gateway);
  const database = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
  );
  try {
    seedDisabledApp(database);
    await page.goto(`${gateway.origin}/#/auth/login`);
    await page
      .getByPlaceholder('请输入用户名', { exact: true })
      .fill('system_admin');
    await page.getByPlaceholder('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'login', exact: true }).click();
    await expect(page).toHaveURL(/\/home/);

    await page.goto(`${gateway.origin}/#/northward/app`);
    const app = page.getByText('Subscription patch fixture', { exact: true });
    await expect(app.first()).toBeVisible();
    await page.locator('.vxe-table button.ant-btn-dangerous:visible').click();
    const [response] = await Promise.all([
      page.waitForResponse(
        (outcome) =>
          outcome.request().method() === 'DELETE' &&
          new URL(outcome.url()).pathname === '/api/northward-app/1001',
      ),
      page
        .getByRole('alertdialog')
        .getByRole('button', { name: /^确\s*认$/ })
        .click(),
    ]);
    expect(response.status()).toBe(200);
    expect([...new URL(response.url()).searchParams]).toEqual([
      ['expected_revision', '1'],
    ]);
    const acknowledgment = await response.json();
    expect(acknowledgment.data).toBe(true);
    await expect(app).toHaveCount(0);
    expect(
      database.prepare('SELECT id FROM app WHERE id=1001').get(),
    ).toBeUndefined();
  } finally {
    database.close();
  }
});
