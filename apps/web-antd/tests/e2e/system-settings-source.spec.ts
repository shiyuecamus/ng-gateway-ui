import { Buffer } from 'node:buffer';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import { api, initializeAdmin, test } from './gateway';

test('settings reads share the running configuration', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  const path = '/system/settings';
  const overview = await api(request, gateway, token, 'GET', path);
  const sections = [
    ['collector', 'collector'],
    ['northward', 'northward'],
    ['southward', 'southward'],
    ['logging_output', 'loggingOutput'],
    ['logging_cleanup', 'loggingCleanup'],
  ] as const;
  for (const [route, field] of sections) {
    expect(
      await api(request, gateway, token, 'GET', `${path}/${route}`),
    ).toEqual(overview[field]);
  }

  const collectionTimeoutMs =
    overview.collector.collectionTimeoutMs.value + 137;
  const collector = `${path}/collector`;
  const result = await api(request, gateway, token, 'PATCH', collector, {
    collectionTimeoutMs,
  });
  expect(result).toMatchObject({
    applied: true,
    persisted: true,
    changedKeys: ['general_collector_collection_timeout_ms'],
  });
  const updated = await api(request, gateway, token, 'GET', collector);
  expect(updated.collectionTimeoutMs).toMatchObject({
    value: collectionTimeoutMs,
    source: 'file',
    envOverridden: false,
  });
  const updatedOverview = await api(request, gateway, token, 'GET', path);
  expect(updatedOverview.collector).toEqual(updated);
  const toml = await readFile(
    resolve(gateway.directory, 'gateway.toml'),
    'utf8',
  );
  expect(toml).toContain(`collection_timeout_ms = ${collectionTimeoutMs}`);
});

test('settings patches and log files use the running configuration', async ({
  gateway,
  page,
  request,
}) => {
  const { password, token } = await initializeAdmin(request, gateway);
  const path = '/system/settings';
  const overview = await api(request, gateway, token, 'GET', path);
  expect(
    await api(request, gateway, token, 'GET', `${path}/logging_control`),
  ).toEqual(overview.loggingControl);

  for (const route of [
    'northward',
    'southward',
    'logging_control',
    'logging_cleanup',
  ]) {
    expect(
      await api(request, gateway, token, 'PATCH', `${path}/${route}`, {}),
    ).toMatchObject({
      applied: true,
      persisted: true,
      changedKeys: [],
    });
  }

  const directory = resolve(gateway.directory, 'settings-log-fixture');
  const output = `${path}/logging_output`;
  await mkdir(directory);
  const changed = await api(request, gateway, token, 'PATCH', output, {
    file: { dir: directory },
  });
  expect(changed).toMatchObject({
    applied: true,
    persisted: true,
    changedKeys: ['logging_output_file_dir'],
  });
  const updatedOutput = await api(request, gateway, token, 'GET', output);
  expect(updatedOutput.file.dir).toMatchObject({
    value: directory,
    source: 'file',
  });
  expect(
    await readFile(resolve(gateway.directory, 'gateway.toml'), 'utf8'),
  ).toContain(directory);

  const name = 'settings-route-proof.log';
  const contents = 'Contents from the configured log directory.\n';
  const file = resolve(directory, name);
  await writeFile(file, contents);
  const filesPath = `${path}/logging_files`;
  const listed = await api(request, gateway, token, 'GET', filesPath);
  expect(listed.files).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name,
        size: String(Buffer.byteLength(contents)),
        modified_at: expect.stringMatching(/^-?\d+$/),
      }),
    ]),
  );

  const download = await request.post(
    `${gateway.origin}/api${filesPath}/download`,
    {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
        Origin: gateway.origin,
      },
      data: { files: [name] },
    },
  );
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toBe('application/zip');
  const archive = await download.body();
  expect(archive.subarray(0, 4).toString('hex')).toBe('504b0304');
  expect(archive.includes(Buffer.from(name))).toBe(true);
  expect(archive.includes(Buffer.from(contents))).toBe(true);

  const retired = await request.post(
    `${gateway.origin}/api${filesPath}/cleanup`,
    {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
        Origin: gateway.origin,
      },
      data: { dryRun: true },
    },
  );
  expect(retired.status()).toBe(400);
  expect(await retired.json()).toMatchObject({ error: 'JsonMalformed' });
  expect(await readFile(file, 'utf8')).toBe(contents);

  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'showSaveFilePicker', {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);
  await page.getByRole('button', { name: '偏好设置', exact: true }).click();
  const preferences = page.getByRole('dialog', { name: '偏好设置' });
  await preferences.getByRole('tab', { name: '日志', exact: true }).click();
  await preferences
    .getByRole('button', { name: '管理文件', exact: true })
    .click();
  const modal = page.getByRole('dialog', { name: '日志文件' });
  await expect(modal.getByText(name, { exact: true })).toBeVisible();
  await modal.getByText(name, { exact: true }).click();
  const [zipReply, saved] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api${filesPath}/download` &&
        response.request().method() === 'POST',
    ),
    page.waitForEvent('download'),
    modal.getByRole('button', { name: '下载日志', exact: true }).click(),
  ]);
  expect(zipReply.status()).toBe(200);
  expect(zipReply.request().headers()['x-gateway-contract']).toBe('boot');
  expect(zipReply.request().postDataJSON()).toEqual({ files: [name] });
  expect(zipReply.headers()['content-type']).toBe('application/zip');
  const savedArchive = await readFile(await saved.path());
  expect(savedArchive.subarray(0, 4).toString('hex')).toBe('504b0304');
  expect(savedArchive.includes(Buffer.from(contents))).toBe(true);
  await expect(
    modal.getByRole('checkbox', { name: 'Dry-run（预演）' }),
  ).toBeChecked();
  const previewResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api${filesPath}/cleanup` &&
      response.request().method() === 'POST',
  );
  await modal.getByRole('button', { name: '清理', exact: true }).click();
  const reply = await previewResponse;
  expect(reply.status()).toBe(200);
  expect(reply.request().headers()['x-gateway-contract']).toBe('boot');
  expect(reply.request().postDataJSON()).toEqual({ dry_run: true });
  const previewBody = await reply.json();
  const preview = previewBody.data;
  expect(preview).toMatchObject({
    deleted: expect.any(Array),
    freed_bytes: expect.stringMatching(/^\d+$/),
  });
  await expect(modal.getByText('清理结果', { exact: true })).toBeVisible();
  expect(await readFile(file, 'utf8')).toBe(contents);
});

test('logging runtime uses the installed host logger', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  const path = '/system/settings';
  const runtime = `${path}/logging_runtime`;
  const original = await api(request, gateway, token, 'GET', runtime);
  const level = original.baseline === 'WARN' ? 'INFO' : 'WARN';
  const changed = await api(request, gateway, token, 'PATCH', runtime, {
    level,
  });
  expect(changed).toMatchObject({
    baseline: level,
    effective: level,
    overrideTtl: original.overrideTtl,
  });
  expect(await api(request, gateway, token, 'GET', runtime)).toEqual(changed);
  const overview = await api(request, gateway, token, 'GET', path);
  expect(overview.loggingRuntime).toEqual(changed);

  await api(request, gateway, token, 'PATCH', runtime, { level: 'INFO' });
  const directory = resolve(gateway.directory, 'installed-logger-fixture');
  await mkdir(directory);
  const output = await api(
    request,
    gateway,
    token,
    'PATCH',
    `${path}/logging_output`,
    {
      file: { dir: directory, enabled: true },
    },
  );
  expect(output).toMatchObject({ applied: true, persisted: true });
  expect(output.runtimeWarning).toBeUndefined();
  await api(request, gateway, token, 'GET', '/northward-sub/device-tree');

  await expect
    .poll(
      async () => {
        const names = await readdir(directory);
        const hostLogs = names.filter(
          (name) => name === 'host.log' || name.startsWith('host.log.'),
        );
        const logs = await Promise.all(
          hostLogs.map((name) => readFile(resolve(directory, name), 'utf8')),
        );
        return logs.join('');
      },
      { timeout: 5000 },
    )
    .toContain('device_tree built');
});

test('application and channel leases use the installed log controller', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  const database = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
  );
  try {
    database.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
    database
      .prepare(
        "INSERT INTO driver(id,name,driver_type,source,version,boot_contract,sdk_version,os_type,os_arch,size,path,checksum,metadata) VALUES(2048,'fixture','fixture',0,'1.0.0','boot','0.0.0-boot',2,1,1,'/fixture/driver',?,'{}')",
      )
      .run('a'.repeat(64));
    database.exec(`
      INSERT INTO app(id,plugin_id,name,config,retry_policy,queue_policy,status)
      VALUES(2048,1,'App logging fixture','{}','{}','{}',1);
      INSERT INTO channel(id,driver_id,name,connection_policy,driver_config,status)
      VALUES(2048,2048,'Channel logging fixture','{}','{}',1);
      COMMIT;
    `);
  } finally {
    database.close();
  }

  const runtime = '/system/settings/logging_runtime';
  const baseline = await api(request, gateway, token, 'PATCH', runtime, {
    level: 'WARN',
  });
  const ttl = baseline.overrideTtl;
  const app = '/northward-app/2048/log-level';
  const channel = '/channel/2048/log-level';
  const appWithoutLease = { appId: 2048, effective: 'WARN', ttl };
  const channelWithoutLease = { channelId: 2048, effective: 'WARN', ttl };
  expect(await api(request, gateway, token, 'GET', app)).toEqual(
    appWithoutLease,
  );
  expect(await api(request, gateway, token, 'GET', channel)).toEqual(
    channelWithoutLease,
  );

  const appOverride = await api(request, gateway, token, 'PUT', app, {
    level: 'TRACE',
  });
  expect(appOverride).toMatchObject({
    appId: 2048,
    effective: 'TRACE',
    override: { level: 'TRACE', ttlMs: ttl.defaultMs },
    ttl,
  });
  expect(appOverride.override.expiresAtMs).toBeGreaterThan(Date.now());
  expect(await api(request, gateway, token, 'GET', channel)).toEqual(
    channelWithoutLease,
  );

  const channelOverride = await api(request, gateway, token, 'PUT', channel, {
    level: 'DEBUG',
    ttlMs: ttl.maxMs,
  });
  expect(channelOverride).toMatchObject({
    channelId: 2048,
    effective: 'DEBUG',
    override: { level: 'DEBUG', ttlMs: ttl.maxMs },
    ttl,
  });
  expect(await api(request, gateway, token, 'GET', app)).toEqual(appOverride);

  const headers = {
    'X-Gateway-Contract': 'boot',
    Authorization: `Bearer ${token}`,
    Origin: gateway.origin,
  };
  for (const [route, status] of [
    [app, 400],
    [channel, 400],
    ['/northward-app/2049/log-level', 404],
    ['/channel/2049/log-level', 404],
  ] as const) {
    const response = await request.put(`${gateway.origin}/api${route}`, {
      data: { level: 'DEBUG', ttlMs: 0 },
      headers,
    });
    expect(response.status(), route).toBe(status);
  }
  expect(await api(request, gateway, token, 'GET', app)).toEqual(appOverride);
  expect(await api(request, gateway, token, 'GET', channel)).toEqual(
    channelOverride,
  );
  expect(await api(request, gateway, token, 'DELETE', app)).toEqual(
    appWithoutLease,
  );
  expect(await api(request, gateway, token, 'GET', channel)).toEqual(
    channelOverride,
  );
  expect(await api(request, gateway, token, 'DELETE', channel)).toEqual(
    channelWithoutLease,
  );
});
