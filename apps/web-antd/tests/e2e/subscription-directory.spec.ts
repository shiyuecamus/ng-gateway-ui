import type { DeviceDirectoryView } from '../../src/api/generated/device-directory-view';

import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import {
  api,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  publishFixture,
  test,
} from './gateway';

test('the real selector pages a sparse directory, retains unloaded choices and persists all-device selection', async ({
  gateway,
  page,
  request,
}) => {
  const admin = await initializeAdmin(request, gateway);
  let token = admin.token;
  for (const [kind, name] of [
    ['driver', 'ng_driver_modbus'],
    ['plugin', 'ng_plugin_thingsboard'],
  ] as const) {
    await installNativeArtifact(request, gateway, token, kind, name);
  }
  const drivers = await api(request, gateway, token, 'GET', '/driver/list');
  const driver = drivers.find(
    (row: { driverType: string }) => row.driverType === 'modbus',
  );
  const plugins = await api(request, gateway, token, 'GET', '/plugin/list');
  const plugin = plugins.find(
    (row: { pluginType: string }) => row.pluginType === 'thingsboard',
  );
  const rootName = 'Directory source';
  await publishFixture(request, gateway, token, 'POST', '/channel', {
    name: rootName,
    driver_id: driver.id,
    collection_type: 1,
    period: 1000,
    report_type: 0,
    status: 1,
    connection_policy: {},
    driver_config: {
      connection: { kind: 'tcp', host: '127.0.0.1', port: 502 },
      byteOrder: 0,
      wordOrder: 0,
    },
  });
  const channels = await api(request, gateway, token, 'GET', '/channel/list');
  const root = channels.find((row: { name: string }) => row.name === rootName);
  const databasePath = resolve(gateway.directory, 'data/ng-gateway.db');
  const appName = 'Paged selector fixture';
  await gateway.restart(undefined, () => {
    const db = new DatabaseSync(databasePath);
    try {
      db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
      const channel = db.prepare(
        'INSERT INTO channel(id,name,driver_id,collection_type,period,report_type,status,connection_policy,driver_config) SELECT ?,?,driver_id,collection_type,period,report_type,status,connection_policy,driver_config FROM channel WHERE id=?',
      );
      const configuration = db.prepare(
        'INSERT INTO channel_configuration(channel_id,desired_revision,applied_revision,state,last_error,updated_at) SELECT ?,desired_revision,applied_revision,state,last_error,updated_at FROM channel_configuration WHERE channel_id=?',
      );
      for (let id = 100; id < 153; id++) {
        channel.run(id, `Empty ${id}`, root.id);
        configuration.run(id, root.id);
      }
      const add = db.prepare(
        "INSERT INTO device(id,channel_id,device_name,device_type,status,driver_config) VALUES(?,?,?,'modbus',1,?)",
      );
      for (let id = 1; id <= 1203; id++)
        add.run(id, root.id, `Meter ${id}`, JSON.stringify({ slaveId: 1 }));
      db.prepare(
        "INSERT INTO app(id,plugin_id,name,config,retry_policy,queue_policy,status,desired_revision,applied_revision,configuration_state) VALUES(700,?,?,?,?,?,1,1,1,'disabled')",
      ).run(
        plugin.id,
        appName,
        JSON.stringify({
          connection: {
            mode: 'none',
            host: '127.0.0.1',
            port: 1883,
            client_id: 'directory-fixture',
          },
          communication: { qos: 1 },
        }),
        '{}',
        JSON.stringify({
          latestCapacity: 10_000,
          latestMaxBytes: 33_554_432,
          deliveryMaxInFlight: 16,
          deliveryMaxPayloadBytes: 262_144,
          deliveryTimeoutMs: 30_000,
          deliveryRetryMs: 1000,
        }),
      );
      db.exec('COMMIT');
    } finally {
      db.close();
    }
  });
  token = await loginAdmin(request, gateway, admin.password);
  const route = '/northward-sub/device-tree';
  const read = (query = ''): Promise<DeviceDirectoryView> =>
    api(request, gateway, token, 'GET', route + query);
  const first = await read();
  expect(first.records).toHaveLength(50);
  expect(first.records[0]).toEqual({ id: root.id, name: rootName });
  const last = await read(`?after_id=${first.next_after_id}`);
  expect(last.records).toHaveLength(4);
  expect(last.next_after_id).toBeNull();
  expect(await read('?channel_id=152')).toEqual({
    records: [],
    next_after_id: null,
  });
  const headers = {
    'X-Gateway-Contract': 'boot',
    Authorization: `Bearer ${token}`,
  };
  for (const bad of [
    '?channelId=2',
    '?page_size=501',
    '?page_size=0',
    '?after_id=3&after_id=4',
  ]) {
    const response = await request.get(`${gateway.origin}/api${route}${bad}`, {
      headers,
    });
    expect(response.status()).toBe(400);
  }
  let cursor: null | number = null;
  const ids: number[] = [];
  do {
    const batch: DeviceDirectoryView = await read(
      `?channel_id=${root.id}&page_size=500${cursor === null ? '' : `&after_id=${cursor}`}`,
    );
    ids.push(...batch.records.map((node) => node.id));
    cursor = batch.next_after_id;
  } while (cursor !== null);
  expect(ids).toEqual(Array.from({ length: 1203 }, (_, i) => i + 1));
  await api(request, gateway, token, 'POST', '/northward-sub', {
    app_id: 700,
    all_devices: false,
    device_ids: [1203],
    priority: 1,
  });
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);
  const observed: URL[] = [];
  page.on('request', (out) => {
    const url = new URL(out.url());
    if (url.pathname === `/api${route}`) observed.push(url);
  });
  await page.goto(`${gateway.origin}/#/northward/app`);
  await expect(page.getByText(appName, { exact: true }).first()).toBeVisible();
  const button = page
    .locator('.vxe-table button[code="subscription"]:visible')
    .first();
  await button.click();
  const picker = page.getByTestId('subscription-device-directory');
  await expect(
    picker.getByRole('button', { name: rootName, exact: true }),
  ).toBeVisible();
  expect(observed.every((url) => !url.searchParams.has('channel_id'))).toBe(
    true,
  );
  await picker.getByRole('button', { name: /已选设备.*1/ }).click();
  await expect(picker.getByText('设备 #1203', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: /^通\s*道$/ }).click();
  await picker.getByRole('button', { name: rootName, exact: true }).click();
  await picker.getByRole('checkbox', { name: 'Meter 1', exact: true }).check();
  const branch = picker.getByRole('listitem').filter({ hasText: rootName });
  await branch.getByRole('button', { name: '下一页' }).click();
  await picker.getByRole('checkbox', { name: 'Meter 51', exact: true }).check();
  const dialog = page.getByRole('dialog');
  const save = async () => {
    const applied = page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' &&
        new URL(res.url()).pathname === '/api/northward-sub',
    );
    await dialog.getByRole('button', { name: /确\s*[认定]/ }).click();
    const response = await applied;
    expect(response.status()).toBe(200);
  };
  await save();
  const stored = async () => {
    const result = await api(
      request,
      gateway,
      token,
      'GET',
      '/northward-sub/page?app_id=700',
    );
    return result.records[0];
  };
  const specific = await stored();
  expect(specific.device_ids).toEqual([1203, 1, 51]);
  await button.click();
  await dialog.getByRole('switch').click();
  await save();
  await gateway.restart(undefined, () => {
    const db = new DatabaseSync(databasePath, { readOnly: true });
    try {
      expect(
        db
          .prepare(
            'SELECT all_devices,device_ids FROM app_sub WHERE app_id=700',
          )
          .get(),
      ).toEqual({ all_devices: 1, device_ids: null });
    } finally {
      db.close();
    }
  });
  token = await loginAdmin(request, gateway, admin.password);
  expect(await stored()).toMatchObject({ all_devices: true, device_ids: null });
  const resumed = await read(`?channel_id=${root.id}&after_id=1202`);
  expect(resumed.records).toEqual([{ id: 1203, name: 'Meter 1203' }]);
});
