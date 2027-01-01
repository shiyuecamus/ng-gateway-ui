import type { Page } from '@playwright/test';

import type { WsMetricsView } from '@vben/types/generated/ws-metrics-view';
import type {
  MetricsSnapshotMessage,
  MetricsSubscribeMessage,
} from '@vben/types/metrics';

import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import { selectOption } from './commissioning-workspace';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  newChannelProposal,
  publishFixture,
  test,
} from './gateway';

async function readMetrics(
  page: Page,
  ticket: { protocol: string; ticket_protocol: string },
  channelId: number,
  appId: number,
) {
  const url = new URL('/api/ws/metrics', page.url());
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return page.evaluate(
    ({ appId, channelId, endpoint, ticket }) =>
      new Promise<MetricsSnapshotMessage[]>((resolve, reject) => {
        const socket = new WebSocket(endpoint, [
          ticket.protocol,
          ticket.ticket_protocol,
        ]);
        const subscriptions: MetricsSubscribeMessage[] = [
          { type: 'subscribe', scope: 'global', request_id: 'global' },
          {
            type: 'subscribe',
            scope: 'channel',
            request_id: 'channel',
            id: channelId,
          },
          {
            type: 'subscribe',
            scope: 'device',
            request_id: 'device',
            id: channelId,
          },
          { type: 'subscribe', scope: 'app', request_id: 'app', id: appId },
        ];
        const snapshots = new Map<string, MetricsSnapshotMessage>();
        const grants = new Map<string, string>();
        let sequence = 0n;
        const deadline = setTimeout(() => {
          socket.close();
          reject(new Error('Timed out waiting for all scoped metrics'));
        }, 8000);
        socket.addEventListener('open', () => {
          for (const subscription of subscriptions) {
            socket.send(JSON.stringify(subscription));
          }
        });
        socket.addEventListener('close', () => {
          clearTimeout(deadline);
          if (snapshots.size !== subscriptions.length) {
            reject(
              new Error('Metrics stream closed before all scope snapshots'),
            );
          }
        });
        socket.addEventListener('message', (event) => {
          try {
            const frame = JSON.parse(event.data) as
              | WsMetricsView
              | {
                  messages: MetricsSnapshotMessage[];
                  sequence: string;
                  type: 'batch';
                };
            if (frame.type === 'subscribed') {
              if (
                !subscriptions.some(
                  (s) =>
                    s.request_id === frame.request_id &&
                    s.scope === frame.scope &&
                    (s.id ?? null) === frame.id,
                ) ||
                grants.has(frame.request_id)
              )
                throw new Error('Unknown metrics grant');
              grants.set(frame.request_id, frame.subscription_id);
              return;
            }
            if (
              frame.type !== 'batch' ||
              frame.sequence !== String(sequence + 1n) ||
              frame.messages.length === 0
            )
              throw new Error('Invalid metrics sequence');
            const scopes = new Set<string>();
            for (const message of frame.messages) {
              if (
                message.type !== 'snapshot' ||
                message.scope !== message.request_id ||
                !message.data ||
                !Number.isSafeInteger(Number(message.ts)) ||
                grants.get(message.scope) !== message.subscription_id ||
                !message.transfer_id ||
                scopes.has(message.scope) ||
                !subscriptions.some(
                  (s) =>
                    s.scope === message.scope &&
                    s.id === ('id' in message ? message.id : undefined),
                )
              ) {
                throw new Error('Invalid metrics application');
              }
              scopes.add(message.scope);
            }
            for (const message of frame.messages)
              snapshots.set(message.scope, message);
            sequence++;
            const receipts = frame.messages.map((message) => ({
              transfer_id: message.transfer_id,
              part: 0,
              state: 'applied',
            }));
            socket.send(
              JSON.stringify({
                type: 'ack',
                sequence: frame.sequence,
                receipts,
              }),
            );
          } catch (error) {
            clearTimeout(deadline);
            socket.close();
            reject(error);
            return;
          }
          if (snapshots.size === subscriptions.length) {
            clearTimeout(deadline);
            socket.close();
            resolve([...snapshots.values()]);
          }
        });
      }),
    { appId, channelId, endpoint: url.href, ticket },
  );
}

async function freePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  listener.close();
  await once(listener, 'close');
  return address.port;
}

test('operator views northward and southward public certificates from the real gateway', async ({
  page,
  gateway,
  request,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const headers = { 'X-Gateway-Contract': 'boot' };
  const { token: admin, password } = await initializeAdmin(request, gateway);

  await installNativeArtifact(
    request,
    gateway,
    admin,
    'driver',
    'ng_driver_opcua',
  );
  await installNativeArtifact(
    request,
    gateway,
    admin,
    'plugin',
    'ng_plugin_opcua_server',
  );
  const drivers = await api(request, gateway, admin, 'GET', '/driver/list');
  const driver = drivers.find(
    (item: { driverType: string }) => item.driverType === 'opcua',
  );
  const plugins = await api(request, gateway, admin, 'GET', '/plugin/list');
  const plugin = plugins.find(
    (item: { pluginType: string }) => item.pluginType === 'opcua-server',
  );
  expect(driver).toBeTruthy();
  expect(plugin).toBeTruthy();

  const serverPort = await freePort();
  const serverConfig = {
    bind_addr: `127.0.0.1:${serverPort}`,
    advertised_endpoints: [`opc.tcp://127.0.0.1:${serverPort}/`],
    application_uri: 'urn:ng:browser:server',
    product_uri: 'urn:ng:browser:product',
    namespace_uri: 'urn:ng:browser:points',
    trusted_client_certs: [],
    allow_no_security_endpoint: false,
    drop_policy: 'discard_oldest',
  };
  const queuePolicy = {
    latestCapacity: 10_000,
    latestMaxBytes: 32 * 1024 * 1024,
    deliveryMaxInFlight: 16,
    deliveryMaxPayloadBytes: 256 * 1024,
    deliveryTimeoutMs: 30_000,
    deliveryRetryMs: 1000,
  };
  await api(request, gateway, admin, 'POST', '/northward-app', {
    pluginId: plugin.id,
    name: 'browser-server',
    description: 'Real certificate browser peer',
    config: serverConfig,
    retryPolicy: {},
    queuePolicy,
  });
  const apps = await api(request, gateway, admin, 'GET', '/northward-app/list');
  const app = apps.find(
    (item: { name: string }) => item.name === 'browser-server',
  );
  expect(app).toBeTruthy();
  const serverResponse = await request.get(
    `${gateway.origin}/api/northward-app/${app.id}/opcua-server/certificate.der`,
    { headers: { ...headers, Authorization: `Bearer ${admin}` } },
  );
  expect(serverResponse.status()).toBe(200);
  const serverDer = await serverResponse.body();
  const whitespaceTailDer = Buffer.from(serverDer);
  whitespaceTailDer[whitespaceTailDer.length - 1] = 0x09;
  const attachment = {
    name: 'signature-tail.der',
    mimeType: 'application/pkix-cert',
    buffer: whitespaceTailDer,
  };
  const binaryPreview = await request.post(
    `${gateway.origin}/api/certificate/preview`,
    {
      headers: { ...headers, Authorization: `Bearer ${admin}` },
      multipart: { file: attachment },
    },
  );
  expect(binaryPreview.status(), 'DER signature octets must be preserved').toBe(
    200,
  );
  const binaryPreviewBody = await binaryPreview.json();
  expect(Buffer.from(binaryPreviewBody.data.der_base64, 'base64')).toEqual(
    whitespaceTailDer,
  );
  expect(binaryPreviewBody.data).not.toHaveProperty('derBase64');
  const namedPreview = await request.post(
    `${gateway.origin}/api/certificate/preview`,
    {
      headers: { ...headers, Authorization: `Bearer ${admin}` },
      multipart: { certificate: attachment },
    },
  );
  expect(namedPreview.status()).toBe(200);
  const namedPreviewBody = await namedPreview.json();
  expect(namedPreviewBody.data).toEqual(binaryPreviewBody.data);
  const repeatedPart = await request.post(
    `${gateway.origin}/api/certificate/preview`,
    {
      headers: { ...headers, Authorization: `Bearer ${admin}` },
      multipart: { file: attachment, extra: attachment },
    },
  );
  expect(repeatedPart.status()).toBe(400);

  const channelConfig = {
    applicationName: 'browser-client',
    applicationUri: 'urn:ng:browser:client',
    url: `opc.tcp://127.0.0.1:${serverPort}/`,
    auth: { kind: 'anonymous' },
    securityPolicy: 3,
    securityMode: 3,
    trustedServerCerts: [serverDer.toString('base64')],
  };
  const channelBase = {
    driverId: driver.id,
    collectionType: 1,
    period: 1000,
    reportType: 0,
    connectionPolicy: {
      connectTimeoutMs: 1000,
      readTimeoutMs: 1000,
      writeTimeoutMs: 1000,
    },
  };
  await publishFixture(
    request,
    gateway,
    admin,
    'POST',
    '/channel',
    channelCreateRequest({
      ...channelBase,
      name: 'browser-secure-client',
      driverConfig: channelConfig,
    }),
  );
  await publishFixture(
    request,
    gateway,
    admin,
    'POST',
    '/channel',
    channelCreateRequest({
      ...channelBase,
      name: 'browser-none-client',
      driverConfig: {
        ...channelConfig,
        applicationName: 'browser-none',
        applicationUri: 'urn:ng:browser:none',
        securityPolicy: 0,
        securityMode: 1,
        trustedServerCerts: [],
      },
    }),
  );
  const channels = await api(request, gateway, admin, 'GET', '/channel/list');
  const secure = channels.find(
    (item: { name: string }) => item.name === 'browser-secure-client',
  );
  const noSecurity = channels.find(
    (item: { name: string }) => item.name === 'browser-none-client',
  );
  expect(secure).toBeTruthy();
  expect(noSecurity).toBeTruthy();
  const secureIdentity = await api(
    request,
    gateway,
    admin,
    'GET',
    `/channel/${secure.id}/opcua-client/certificate`,
  );
  const clientDer = Buffer.from(
    secureIdentity.certificate.der_base64,
    'base64',
  );
  expect(createHash('sha256').update(clientDer).digest('hex')).toBe(
    secureIdentity.certificate.sha256_hex,
  );

  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);

  await page.goto(`${gateway.origin}/#/northward/app`);
  const appRow = page.locator('tr').filter({ hasText: 'browser-server' });
  await expect(appRow).toBeVisible();
  await appRow.locator('button[code="certificate"]').click();
  const serverDialog = page.getByRole('dialog');
  await expect(serverDialog.getByText('urn:ng:browser:server')).toBeVisible();
  await expect(
    serverDialog.getByTitle(
      createHash('sha256').update(serverDer).digest('hex'),
      { exact: true },
    ),
  ).toBeVisible();
  const serverDownload = page.waitForEvent('download');
  await serverDialog
    .getByRole('button', { name: '下载公钥证书（DER）' })
    .click();
  const serverFile = await serverDownload;
  expect(await readFile(await serverFile.path())).toEqual(serverDer);
  await serverDialog.getByRole('button', { name: /关\s*闭/ }).click();

  await appRow.locator('button[code="edit"]').click();
  const appDrawer = page.getByRole('dialog');
  await expect(appDrawer).toBeVisible();
  for (let step = 0; step < 2; step += 1) {
    await appDrawer.getByRole('button', { name: '下一步' }).click();
  }
  await expect(
    appDrawer.getByRole('button', { name: '上传并预览客户端证书' }),
  ).toBeVisible();
  await appDrawer.locator('input[type="file"]').setInputFiles({
    name: 'browser-client.der',
    mimeType: 'application/pkix-cert',
    buffer: clientDer,
  });
  await expect(page.getByText('确认信任客户端证书')).toBeVisible();
  await page
    .getByRole('button', { name: /确\s*认/ })
    .last()
    .click();
  await expect(page.getByText('证书已加入表单')).toBeVisible();
  await appDrawer.getByRole('button', { name: /提\s*交/ }).click();
  await expect(appDrawer).not.toBeVisible();
  const updatedApp = await api(
    request,
    gateway,
    admin,
    'GET',
    `/northward-app/detail/${app.id}`,
  );
  expect(updatedApp.desired_revision).toBe('2');
  expect(updatedApp.config.trusted_client_certs).toContain(
    clientDer.toString('base64'),
  );
  await publishFixture(request, gateway, admin, 'POST', '/device', {
    channel_id: secure.id,
    device_name: 'Browser metrics device',
    device_type: 'OPC UA',
    driver_config: {},
  });
  const [device] = await api(
    request,
    gateway,
    admin,
    'GET',
    `/channel/${secure.id}/sub-devices`,
  );
  expect(device).toMatchObject({ device_name: 'Browser metrics device' });
  const configured = await api(
    request,
    gateway,
    admin,
    'GET',
    `/channel/detail/${secure.id}`,
  );
  await api(request, gateway, admin, 'POST', `/channel/${secure.id}/activate`, {
    recovery: 'reconnect',
    expectedRevision: configured.configuration.desired_revision,
  });
  await expect
    .poll(async () => {
      const channel = await api(
        request,
        gateway,
        admin,
        'GET',
        `/channel/detail/${secure.id}`,
      );
      return channel.connection_state?.phase;
    })
    .toBe('Connected');

  const ticket = await api(request, gateway, admin, 'POST', '/auth/ws-ticket', {
    endpoint: 'metrics',
  });
  const snapshots = await readMetrics(page, ticket, secure.id, app.id);
  expect(snapshots.every((snapshot) => /^\d+$/.test(snapshot.ts))).toBe(true);
  const global = snapshots.find((snapshot) => snapshot.scope === 'global');
  expect(global?.data.version).toEqual(expect.any(String));
  expect(global?.data.state).toBe('running');
  expect(
    snapshots.find((snapshot) => snapshot.scope === 'channel'),
  ).toMatchObject({
    id: secure.id,
    data: { channel_id: secure.id, name: secure.name, device_count: '1' },
  });
  expect(
    snapshots.find((snapshot) => snapshot.scope === 'device'),
  ).toMatchObject({
    id: secure.id,
    data: {
      rows: [
        {
          device_id: device.id,
          channel_id: secure.id,
          device_name: device.device_name,
          collect_success_total: expect.stringMatching(/^\d+$/),
        },
      ],
    },
  });
  const appMetrics = snapshots.find((snapshot) => snapshot.scope === 'app');
  expect(appMetrics).toMatchObject({
    id: app.id,
    data: { app_id: app.id, name: app.name },
  });

  await page.goto(`${gateway.origin}/#/home`);
  await expect(
    page.getByText(`running · v${global?.data.version}`),
  ).toBeVisible();
  await page.goto(
    `${gateway.origin}/#/southward/channel/${secure.id}/observability`,
  );
  await expect(
    page.getByText(device.device_name, { exact: true }),
  ).toBeVisible();
  await page.goto(`${gateway.origin}/#/northward/app/${app.id}/observability`);
  await expect(
    page.getByText(appMetrics?.data.connection_state.phase ?? '', {
      exact: true,
    }),
  ).toBeVisible();

  await page.goto(`${gateway.origin}/#/southward/channel`);
  const secureRow = page
    .locator('tr')
    .filter({ hasText: 'browser-secure-client' });
  await expect(secureRow).toBeVisible();
  await secureRow.locator('button[code="certificate"]').click();
  const clientDialog = page.getByRole('dialog');
  await expect(clientDialog.getByText('urn:ng:browser:client')).toBeVisible();
  await expect(
    clientDialog.getByTitle(secureIdentity.certificate.sha256_hex, {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    clientDialog.getByText(configured.configuration.desired_revision, {
      exact: true,
    }),
  ).toBeVisible();
  const clientDownload = page.waitForEvent('download');
  await clientDialog.getByRole('button', { name: '下载公钥 DER' }).click();
  const clientFile = await clientDownload;
  expect(await readFile(await clientFile.path())).toEqual(clientDer);
  await clientDialog.getByRole('button', { name: /关\s*闭/ }).click();

  const noneRow = page.locator('tr').filter({ hasText: 'browser-none-client' });
  await expect(noneRow).toBeVisible();
  await noneRow.locator('button[code="certificate"]').click();
  await expect(page.getByText('不使用 OPC UA 客户端应用证书')).toBeVisible();
  await expect(page.getByRole('button', { name: '下载公钥 DER' })).toHaveCount(
    0,
  );
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /关\s*闭/ })
    .click();

  const uploadConfig = {
    ...channelConfig,
    applicationName: 'browser-upload-client',
    applicationUri: 'urn:ng:browser:upload-client',
    trustedServerCerts: [],
  };
  const createUpload = (driverConfig: typeof uploadConfig) =>
    channelCreateRequest({
      ...channelBase,
      name: 'browser-upload-client',
      status: 1,
      driverConfig,
    });
  const invalid = await request.post(newChannelProposal(gateway), {
    headers: { ...headers, Authorization: `Bearer ${admin}` },
    data: createUpload(uploadConfig),
  });
  expect(invalid.status(), await invalid.text()).toBe(422);
  expect(
    await api(request, gateway, admin, 'GET', '/channel/list'),
  ).not.toContainEqual(
    expect.objectContaining({ name: 'browser-upload-client' }),
  );
  // A disabled channel can be upgraded to a pinned connection in a single reviewed edit.
  const created = await publishFixture(
    request,
    gateway,
    admin,
    'POST',
    '/channel',
    createUpload({ ...uploadConfig, securityPolicy: 0, securityMode: 1 }),
  );
  expect(created).toHaveProperty('change_id');
  await page.reload();
  const uploadRow = page
    .locator('tr')
    .filter({ hasText: 'browser-upload-client' });
  await expect(uploadRow).toBeVisible();
  await uploadRow.locator('button[code="edit"]').click();
  const channelDrawer = page.getByRole('dialog');
  await expect(channelDrawer).toBeVisible();
  for (let step = 0; step < 2; step += 1) {
    await channelDrawer.getByRole('button', { name: '下一步' }).click();
  }
  await expect(
    channelDrawer.getByRole('button', {
      name: '上传并预览设备证书',
    }),
  ).toBeVisible();
  for (const [label, option] of [
    ['安全策略', 'Basic256Sha256'],
    ['安全模式', '签名加密'],
  ] as const) {
    await channelDrawer
      .getByRole('combobox', { name: `* ${label}`, exact: true })
      .press('ArrowDown');
    await selectOption(page, option);
  }
  const [previewResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/certificate/preview') &&
        response.request().method() === 'POST',
      { timeout: 15_000 },
    ),
    channelDrawer.locator('input[type="file"]').setInputFiles({
      name: 'server.der',
      mimeType: 'application/pkix-cert',
      buffer: serverDer,
    }),
  ]);
  expect(
    previewResponse.status(),
    `Server certificate preview response: ${await previewResponse.text()}`,
  ).toBe(200);
  await expect(page.getByText('确认信任设备证书')).toBeVisible();
  await page
    .getByRole('button', { name: /确\s*认/ })
    .last()
    .click();
  await expect(page.getByText('证书已加入表单')).toBeVisible();
  const stagedEdit = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname === '/api/channel',
  );
  await channelDrawer.getByRole('button', { name: /提\s*交/ }).click();
  const changedFields = await stagedEdit;
  expect(changedFields.status()).toBe(200);
  const patch = changedFields.request().postDataJSON();
  expect(patch.retained_driver_fields).toContain('url');
  expect(patch.driver_config).not.toHaveProperty('url');
  expect(patch.driver_config).toMatchObject({
    securityMode: 3,
    securityPolicy: 3,
  });
  await expect(page.getByTestId('edit-review')).toBeVisible();
  await expect(page.getByTestId('edit-reconnect')).toHaveCount(0);
  await page.getByTestId('edit-publish').click();
  await expect(page.getByTestId('edit-change-id')).toBeVisible();
  await page
    .getByRole('button', { name: /^完\s*成$/ })
    .last()
    .click();
  await expect(page.getByTestId('edit-review')).not.toBeVisible();
  await expect(channelDrawer).not.toBeVisible();
  const updatedChannels = await api(
    request,
    gateway,
    admin,
    'GET',
    '/channel/list',
  );
  const uploaded = updatedChannels.find(
    (item: { name: string }) => item.name === 'browser-upload-client',
  );
  expect(uploaded).toMatchObject({
    status: 1,
    driver_config: { securityMode: 3, securityPolicy: 3 },
  });
  expect(uploaded.driver_config.trustedServerCerts).toContain(
    serverDer.toString('base64'),
  );
  expect(errors).toEqual([]);
});
