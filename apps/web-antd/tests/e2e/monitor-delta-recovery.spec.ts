import type { APIRequestContext, Page, WebSocketRoute } from '@playwright/test';
import type { Socket } from 'node:net';

import type {
  MonitorSample,
  WsMonitorView,
} from '@vben/types/generated/ws-monitor-view';

import type { Gateway } from './gateway';

import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import process from 'node:process';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  api,
  test as base,
  initializeAdmin,
  installNativeArtifact,
  publishFixture,
} from './gateway';

// The channel has no configured registers. Its transport has to join before
// correction and must never send a request to an unrelated port.
interface IdleTransport {
  port: number;
  listen: () => Promise<void>;
}

const test = base.extend<{ idle: IdleTransport }>({
  idle: async ({ gateway }, use) => {
    expect(new URL(gateway.origin).hostname).toBe('127.0.0.1');
    const sockets = new Set<Socket>();
    let bytes = 0;
    const server = createServer((socket) => {
      sockets.add(socket);
      socket.on('data', (data) => {
        bytes += data.length;
      });
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => socket.destroy());
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const socket = server.address();
    if (!socket || typeof socket === 'string')
      throw new Error('Missing owned endpoint');
    const { port } = socket;
    const close = async () => {
      const retired = once(server, 'close');
      server.close();
      for (const active of sockets) active.destroy();
      await retired;
    };
    await close();
    try {
      await use({
        port,
        listen: async () => {
          server.listen(port, '127.0.0.1');
          await once(server, 'listening');
        },
      });
    } finally {
      if (server.listening) await close();
      expect(bytes).toBe(0);
    }
  },
});

function makeSample(
  pointId: number,
  pointKey: string,
  value: number,
  isoTime: string,
): MonitorSample {
  return {
    point_id: pointId,
    point_key: pointKey,
    value,
    value_type: 5,
    source_quality: { validity: 'good', raw: null, test: false },
    freshness: 'current',
    source_time: isoTime,
    source_time_status: 'provided',
    time_quality: null,
    protocol_time: null,
    received_time: isoTime,
    state_changed_at: isoTime,
    data_time: {
      time: isoTime,
      origin: 'source',
      fallback: null,
    },
    origin: {
      source_id: null,
      config_epoch: '1',
      session_epoch: '1',
      source_epoch: null,
    },
    update_kind: 'observation',
  };
}

async function loginInBrowser(
  page: Page,
  origin: string,
  username: string,
  password: string,
) {
  await page.goto(`${origin}/#/auth/login`);
  await page.getByPlaceholder('请输入用户名', { exact: true }).fill(username);
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().endsWith('/api/auth/login') &&
        res.request().method() === 'POST',
      { timeout: 10_000 },
    ),
    page.getByRole('button', { name: 'login', exact: true }).click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL(/\/home/);
}

async function setupChannelAndDevice(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  channelName: string,
  deviceName: string,
  idle: IdleTransport,
  offline: boolean,
) {
  if (!offline) await idle.listen();
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_modbus',
  );
  const drivers = await api(request, gateway, token, 'GET', '/driver/list');
  const driver = drivers.find(
    (entry: { driverType: string }) => entry.driverType === 'modbus',
  );
  expect(driver).toBeTruthy();

  await publishFixture(
    request,
    gateway,
    token,
    'POST',
    '/channel',
    channelCreateRequest({
      name: channelName,
      driverId: driver.id,
      status: 0,
      collectionType: 1,
      period: 1000,
      reportType: 0,
      connectionPolicy: {
        connectTimeoutMs: 1000,
        readTimeoutMs: 1000,
        writeTimeoutMs: 1000,
      },
      driverConfig: {
        connection: { kind: 'tcp', host: '127.0.0.1', port: idle.port },
        byteOrder: 0,
        wordOrder: 0,
      },
    }),
  );
  const channels = await api(request, gateway, token, 'GET', '/channel/list');
  const channel = channels.find(
    (entry: { name: string }) => entry.name === channelName,
  );
  expect(channel).toBeTruthy();

  const configuration = async () => {
    const detail = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/detail/${channel.id}`,
    );
    return detail.configuration;
  };
  if (offline) {
    const failed = await configuration();
    expect(failed).toMatchObject({ state: 'failed', desired_revision: '1' });
    await idle.listen();
  }
  const change = await publishFixture(
    request,
    gateway,
    token,
    'POST',
    '/device',
    {
      channel_id: channel.id,
      device_name: deviceName,
      device_type: 'modbus',
      driver_config: { slaveId: 1 },
    },
  );
  expect(change.channels[0]).toMatchObject({ state: 'active', applied: '2' });
  expect(await configuration()).toMatchObject({
    state: 'active',
    desired_revision: '2',
    applied_revision: '2',
  });
  const devices = await api(
    request,
    gateway,
    token,
    'GET',
    `/channel/${channel.id}/sub-devices`,
  );
  const device = devices.find(
    (entry: { device_name: string }) => entry.device_name === deviceName,
  );
  expect(device).toBeTruthy();
  return { channelId: channel.id as number, deviceId: device.id as number };
}

test('real gateway monitor stream delivers initial snapshot, ACKs after apply, and enforces live permission revocation', async ({
  gateway,
  page,
  request,
  idle,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const admin = await initializeAdmin(request, gateway);
  const channelName = 'monitor-live-channel';
  const deviceName = 'monitor-live-meter';
  await setupChannelAndDevice(
    request,
    gateway,
    admin.token,
    channelName,
    deviceName,
    idle,
    true,
  );

  // Create a dedicated viewer user with monitor:read + channel/device read scopes.
  const initialViewerPassword = `Initial viewer ${randomUUID()}`;
  const viewerPassword = `Viewer credential ${randomUUID()}`;
  await api(request, gateway, admin.token, 'POST', '/user', {
    username: 'restricted_monitor_viewer',
    password: initialViewerPassword,
    nickname: 'Monitor Viewer',
  });
  const bootstrapLogin = await request.post(
    `${gateway.origin}/api/auth/login`,
    {
      headers: { 'X-Gateway-Contract': 'boot' },
      data: {
        username: 'restricted_monitor_viewer',
        password: initialViewerPassword,
        request_id: randomUUID(),
      },
    },
  );
  expect(bootstrapLogin.status()).toBe(200);
  const bootstrapPayload = (await bootstrapLogin.json()) as {
    data: { token: string };
  };
  const bootstrapToken = bootstrapPayload.data.token;
  await api(request, gateway, bootstrapToken, 'PUT', '/auth/password', {
    old_password: initialViewerPassword,
    new_password: viewerPassword,
  });
  const users = await api(request, gateway, admin.token, 'GET', '/user/list');
  const viewer = users.find(
    (u: { username: string }) => u.username === 'restricted_monitor_viewer',
  );
  expect(viewer).toBeTruthy();

  await api(request, gateway, admin.token, 'POST', '/role', {
    name: 'Monitor Reader',
    code: 'RESTRICTED_MONITOR_READER',
    type: 1,
  });
  const roles = await api(request, gateway, admin.token, 'GET', '/role/list');
  const role = roles.find(
    (r: { code: string }) => r.code === 'RESTRICTED_MONITOR_READER',
  );
  const adminRole = roles.find(
    (r: { code: string }) => r.code === 'SYSTEM_ADMIN',
  );
  expect(role).toBeTruthy();
  expect(adminRole).toBeTruthy();

  // Grant navigation-bearing role for initial menu load, then narrow to RESTRICTED_MONITOR_READER before WS subscribe.
  await api(request, gateway, admin.token, 'PUT', `/user/${viewer.id}/roles`, [
    role.id,
    adminRole.id,
  ]);
  await api(
    request,
    gateway,
    admin.token,
    'PUT',
    `/role/${role.id}/permissions`,
    [
      { kind: 'scope', resource: 'monitor:read', operation: 'access' },
      { kind: 'scope', resource: 'channel:read', operation: 'access' },
      { kind: 'scope', resource: 'device:read', operation: 'access' },
      { kind: 'resource', resource: 'CHANNEL', operation: 'READ' },
      { kind: 'resource', resource: 'DEVICE', operation: 'READ' },
    ],
  );

  // Observe live monitor WS traffic directly with zero interception.
  const receivedBatches: Array<{
    sequence: string;
    types: string[];
    versions: string[];
  }> = [];
  const sentAcks: string[] = [];
  const expectedReceipts = new Map<string, unknown[]>();
  const receivedErrors: string[] = [];
  let wsClosedCount = 0;
  let wsConnectCount = 0;

  page.on('websocket', (socket) => {
    if (new URL(socket.url()).pathname !== '/api/ws/monitor') return;
    expect(new URL(socket.url()).search).toBe('');
    wsConnectCount += 1;
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const frame = JSON.parse(payload);
      if (frame.type === 'batch') {
        expect(Buffer.byteLength(payload)).toBeLessThanOrEqual(1_048_576);
        expectedReceipts.set(
          frame.sequence,
          frame.messages.map(
            (m: Extract<WsMonitorView, { type: 'fragment' }>) => ({
              transfer_id: m.header.transfer_id,
              part: m.header.part,
              state: m.boundary === 'last' ? 'applied' : 'staged',
            }),
          ),
        );
        receivedBatches.push({
          sequence: frame.sequence,
          types: frame.messages.map((m: { type: string }) => m.type),
          versions: frame.messages.map(
            (m: Extract<WsMonitorView, { type: 'fragment' }>) =>
              m.header.version,
          ),
        });
      } else if (frame.type === 'error') {
        receivedErrors.push(frame.code);
      }
    });
    socket.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const frame = JSON.parse(payload);
      if (frame.type === 'ack') {
        expect(frame.receipts).toEqual(expectedReceipts.get(frame.sequence));
        sentAcks.push(frame.sequence);
      }
    });
    socket.on('close', () => {
      wsClosedCount += 1;
    });
  });

  await loginInBrowser(
    page,
    gateway.origin,
    'restricted_monitor_viewer',
    viewerPassword,
  );
  // Narrow viewer strictly to RESTRICTED_MONITOR_READER (non-admin) before opening the live monitor stream.
  await api(request, gateway, admin.token, 'PUT', `/user/${viewer.id}/roles`, [
    role.id,
  ]);
  await page.goto(`${gateway.origin}/#/maintenance/monitor`);
  await page.getByRole('combobox').nth(0).press('ArrowDown');
  await page
    .locator('.ant-select-dropdown:visible')
    .getByText(channelName, { exact: true })
    .click();
  await page.getByRole('combobox').nth(1).press('ArrowDown');
  await page
    .locator('.ant-select-dropdown:visible')
    .getByText(deviceName, { exact: true })
    .click();

  // Wait for real gateway initial Snapshot batch and browser ACK #1.
  await expect
    .poll(() => receivedBatches.length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
  expect(receivedBatches[0]?.sequence).toBe('1');
  expect(receivedBatches[0]?.types).toEqual(['fragment']);
  await expect(
    page.locator('[data-stream-state="synchronized"]'),
  ).toHaveAttribute(
    'data-stream-version',
    receivedBatches[0]?.versions[0] ?? '',
  );
  await expect.poll(() => sentAcks, { timeout: 10_000 }).toEqual(['1']);

  // Live permission revocation via real gateway RBAC mutation immediately disconnects the WS.
  const connectionsBeforeRevoke = wsConnectCount;
  await api(
    request,
    gateway,
    admin.token,
    'PUT',
    `/role/${role.id}/permissions`,
    [{ kind: 'scope', resource: 'channel:read', operation: 'access' }],
  );
  await expect
    .poll(() => receivedErrors, { timeout: 10_000 })
    .toContain('permission_revoked');
  await expect
    .poll(() => wsClosedCount, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
  // Error alert must be visible and client must NOT reconnect after permission_revoked.
  await expect(page.locator('.ant-alert-warning')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(wsConnectCount).toBe(connectionsBeforeRevoke);
  expect(pageErrors).toEqual([]);
});

test('Playwright UI + ACK + server cursor verify v10->v11(A)->v12(B), stale subscription, partial-batch reject, version gap, slow recovery, and stale socket fencing', async ({
  gateway,
  page,
  request,
  idle,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const admin = await initializeAdmin(request, gateway);
  const channelName = 'monitor-delta-channel';
  const deviceName = 'monitor-delta-meter';
  const { channelId, deviceId } = await setupChannelAndDevice(
    request,
    gateway,
    admin.token,
    channelName,
    deviceName,
    idle,
    false,
  );

  // This isolated protocol peer injects invalid states. The adjacent Host and IEC104
  // tests use the live endpoint and do not synthesize application receipts.
  type Fragment = Extract<WsMonitorView, { type: 'fragment' }>;
  type Session = {
    acknowledged: string[];
    applied?: string;
    closed: boolean;
    pending: Map<string, Fragment>;
    requestId: string;
    route: WebSocketRoute;
    subscription: string;
  };
  const sessions: Session[] = [];
  const ticketStatuses: number[] = [];
  page.on('response', (response) => {
    if (
      new URL(response.url()).pathname === '/api/auth/ws-ticket' &&
      response.request().method() === 'POST' &&
      response.request().postDataJSON().endpoint === 'monitor'
    ) {
      ticketStatuses.push(response.status());
    }
  });
  const iso = '2026-12-09T00:00:00Z';
  function message(
    session: Session,
    version: number,
    values: number[],
    base?: number,
  ): Fragment {
    return {
      type: 'fragment',
      header: {
        request_id: session.requestId,
        subscription_id: session.subscription,
        transfer_id: randomUUID(),
        activation_generation: '1',
        version: String(version),
        part: 0,
        offset: 0,
        transfer:
          base === undefined
            ? { kind: 'snapshot' }
            : { kind: 'delta', base_version: String(base) },
        meta: { id: deviceId, channel_id: channelId, device_name: deviceName },
        totals: { telemetry: values.length, client: 0, server: 0, shared: 0 },
        last_update: iso,
      },
      changes: values.map((value, slot) => ({
        op: 'upsert',
        slot,
        scope: 'telemetry',
        sample: makeSample(
          slot + 1,
          `point${String.fromCodePoint(65 + slot)}`,
          value,
          iso,
        ),
      })),
      boundary: 'last',
    };
  }
  function send(
    session: Session,
    sequence: number,
    first: Fragment,
    ...others: unknown[]
  ) {
    session.pending.set(String(sequence), first);
    session.route.send(
      JSON.stringify({
        type: 'batch',
        sequence: String(sequence),
        messages: [first, ...others],
      }),
    );
  }
  await page.routeWebSocket('**/api/ws/monitor', (route) => {
    // Keep the actual upgrade and its ticket lifecycle. Only the application
    // frames are synthetic. No simulated receipt is sent to the Host.
    const upstream = route.connectToServer();
    const index = sessions.length;
    const session: Session = {
      route,
      requestId: '',
      subscription: randomUUID(),
      acknowledged: [],
      pending: new Map(),
      closed: false,
    };
    sessions.push(session);
    route.onClose(async (code, reason) => {
      if (session.closed) return;
      session.closed = true;
      await Promise.all([upstream.close(), route.close({ code, reason })]);
    });
    route.onMessage((raw) => {
      const frame = JSON.parse(String(raw));
      if (frame.type === 'ping') {
        route.send(JSON.stringify({ type: 'pong', ts: frame.ts }));
        return;
      }
      if (frame.type === 'subscribe') {
        expect(frame.selection).toEqual({
          kind: 'page',
          offset: 0,
          limit: 20,
          query: '',
        });
        session.requestId = frame.request_id;
        route.send(
          JSON.stringify({
            type: 'subscribed',
            request_id: session.requestId,
            subscription_id: session.subscription,
            devices: [
              {
                device_id: deviceId,
                channel_id: channelId,
                activation_generation: '1',
                matched: 3,
                selected: 3,
              },
            ],
          }),
        );
        const version = [10, 13, 16, 19, 21, 24, 25, 27, 29][index];
        const value = [100, 777, 1600, 1900, 2100, 2400, 2500, 2700, 2900][
          index
        ];
        if (version === undefined || value === undefined)
          throw new Error('Unexpected monitor retry');
        send(
          session,
          1,
          message(session, version, [value, index === 0 ? 200 : 222, 300]),
        );
      }
      if (frame.type === 'ack') {
        const delivered = session.pending.get(frame.sequence);
        if (!delivered) throw new Error('No matching pending batch');
        const { header } = delivered;
        expect(frame.receipts).toEqual([
          {
            transfer_id: header.transfer_id,
            part: header.part,
            state: delivered.boundary === 'more' ? 'staged' : 'applied',
          },
        ]);
        session.acknowledged.push(frame.sequence);
        session.pending.delete(frame.sequence);
        if (delivered.boundary === 'last') session.applied = header.version;
      }
    });
  });

  await loginInBrowser(page, gateway.origin, 'system_admin', admin.password);
  await page.goto(`${gateway.origin}/#/maintenance/monitor`);
  for (const [index, name] of [channelName, deviceName].entries()) {
    await page.getByRole('combobox').nth(index).press('ArrowDown');
    await page
      .locator('.ant-select-dropdown:visible')
      .getByText(name, { exact: true })
      .click();
  }
  const row = (name: string) =>
    page.locator('tr').filter({ has: page.getByText(name, { exact: true }) });
  const current = async (index: number, version: string, value: string) => {
    await expect.poll(() => sessions[index]?.applied).toBe(version);
    await expect(
      page.locator('[data-stream-state="synchronized"]'),
    ).toHaveAttribute('data-stream-version', version);
    await expect(row('pointA')).toContainText(value);
    const session = sessions[index];
    if (!session) throw new Error('Missing monitor connection');
    return session;
  };
  const first = await current(0, '10', '100');
  await expect(row('pointB')).toContainText('200');
  await expect(row('pointC')).toContainText('300');
  const old = message(first, 999, [99_999]);
  old.header.request_id = 'retired';
  send(first, 2, old);
  const delta = message(first, 12, [111, 222], 10);
  const tail: Fragment = {
    ...delta,
    header: { ...delta.header, part: 1, offset: 1 },
    changes: delta.changes.slice(1),
  };
  delta.changes = delta.changes.slice(0, 1);
  delta.boundary = 'more';
  send(first, 3, delta);
  await expect.poll(() => first.acknowledged).toEqual(['1', '3']);
  expect(first.applied).toBe('10');
  await expect(page.locator('[data-stream-state="catchingUp"]')).toBeVisible();
  await expect(row('pointA')).toContainText('100');
  send(first, 4, tail);
  await current(0, '12', '111');
  await expect(row('pointB')).toContainText('222');
  await expect(row('pointC')).toContainText('300');
  // Count both inserted and replaced text, including nodes removed during
  // recovery. The valid recovery baseline supplies a positive control.
  const screen = await page.locator('body').evaluateHandle((body) => {
    const view = body.ownerDocument.defaultView;
    if (!view) throw new Error('Missing active monitor document');
    type TextNode = {
      querySelectorAll?: (selector: string) => Iterable<TextNode>;
      textContent: null | string;
    };
    type Change = {
      addedNodes: Iterable<TextNode>;
      oldValue: null | string;
      removedNodes: Iterable<TextNode>;
      target: TextNode;
      type: string;
    };
    const seen = new Set<string>();
    function remember(text: null | string) {
      const value = text?.trim().replaceAll(',', '');
      if (value && ['777', '743211', '743212', '743213'].includes(value))
        seen.add(value);
    }
    const observer = new view.MutationObserver((records: Change[]) => {
      for (const record of records) {
        if (record.type === 'characterData') {
          remember(record.oldValue);
          remember(record.target.textContent);
        }
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          remember(node.textContent);
          if (node.querySelectorAll)
            for (const child of node.querySelectorAll('*'))
              remember(child.textContent);
        }
      }
    });
    observer.observe(body, {
      childList: true,
      subtree: true,
      characterData: true,
      characterDataOldValue: true,
    });
    return () => {
      observer.disconnect();
      return [...seen];
    };
  });
  send(first, 5, message(first, 13, [743_211], 12), {
    ...message(first, 14, [444], 13),
    changes: [{ broken: true }],
  });
  await expect.poll(() => first.closed).toBe(true);
  expect(first.acknowledged).toEqual(['1', '3', '4']);
  expect(first.applied).toBe('12');
  await expect(row('pointA')).toHaveCount(0);
  const second = await current(1, '13', '777');
  send(second, 2, message(second, 16, [1600], 15));
  await expect.poll(() => second.closed).toBe(true);
  expect(second.applied).toBe('13');
  expect(second.acknowledged).toEqual(['1']);
  const third = await current(2, '16', '1600');
  await third.route.close({ code: 1008, reason: 'snapshot_required' });
  const fourth = await current(3, '19', '1900');
  await third.route.send(
    JSON.stringify({
      type: 'error',
      code: 'permission_revoked',
      message: 'stale',
    }),
  );
  expect(fourth.closed).toBe(false);
  await expect(row('pointB')).toContainText('222');
  await expect(row('pointC')).toContainText('300');
  send(fourth, 2, message(fourth, 18, [18]));
  await expect.poll(() => fourth.closed).toBe(true);
  expect(fourth.applied).toBe('19');
  const fifth = await current(4, '21', '2100');
  send(fifth, 2, message(fifth, 21, [99]));
  await expect.poll(() => fifth.closed).toBe(true);
  expect(fifth.acknowledged).toEqual(['1']);
  const sixth = await current(5, '24', '2400');
  send(sixth, 2, message(sixth, 23, [1], 24));
  await expect.poll(() => sixth.closed).toBe(true);
  expect(sixth.applied).toBe('24');
  const last = await current(6, '25', '2500');
  expect(last.acknowledged).toEqual(['1']);
  // Distinguish an invalid Int32 tail within a single valid envelope from
  // a duplicate device envelope or an unrelated subscription.
  send(last, 2, message(last, 26, [743_212, 2 ** 31], 25));
  await expect.poll(() => last.closed).toBe(true);
  expect(last.acknowledged).toEqual(['1']);
  expect(last.applied).toBe('25');
  const fresh = await current(7, '27', '2700');
  send(fresh, 2, message(fresh, 28, [743_213], 27), old);
  await expect.poll(() => fresh.closed).toBe(true);
  expect(fresh.acknowledged).toEqual(['1']);
  expect(fresh.applied).toBe('27');
  const recovered = await current(8, '29', '2900');
  expect(recovered.acknowledged).toEqual(['1']);
  expect(ticketStatuses).toEqual(sessions.map(() => 200));
  expect(await screen.evaluate((finish) => finish())).toEqual(['777']);
  await screen.dispose();
  expect(pageErrors).toEqual([]);
});

test('real IEC104 observations advance the server monitor cursor only after browser ACK', async ({
  gateway,
  page,
  request,
}) => {
  const binary = process.env.NG_IEC104_REFERENCE_PEER_BIN;
  test.skip(!binary, 'Requires the independent lib60870 reference peer');
  if (!binary) throw new Error('Missing IEC104 reference peer');
  test.setTimeout(120_000);
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const address = socket.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing peer port');
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  const peer = spawn(binary, [String(address.port), '100', 'delta'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const closed = once(peer, 'close');
  let log = '';
  peer.stdout.on('data', (data) => {
    log += data.toString();
  });
  try {
    await expect.poll(() => log).toContain('ready');
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec104',
    );
    const drivers = await api(request, gateway, token, 'GET', '/driver/list');
    const driver = drivers.find(
      (row: { driverType: string }) => row.driverType === 'iec104',
    );
    const channelName = 'monitor-cursor-channel';
    const deviceName = 'monitor-cursor-meter';
    await publishFixture(
      request,
      gateway,
      token,
      'POST',
      '/channel',
      channelCreateRequest({
        name: channelName,
        driverId: driver.id,
        status: 1,
        collectionType: 0,
        period: null,
        reportType: 1,
        connectionPolicy: {
          connectTimeoutMs: 1000,
          readTimeoutMs: 1000,
          writeTimeoutMs: 1000,
        },
        driverConfig: {
          host: '127.0.0.1',
          port: address.port,
          t0Ms: 10_000,
          t1Ms: 15_000,
          t2Ms: 10_000,
          t3Ms: 20_000,
          autoStartupGeneralInterrogation: false,
          autoStartupCounterInterrogation: false,
          periodicGiIntervalSecs: 0,
          periodicCiIntervalSecs: 0,
        },
      }),
    );
    const channels = await api(request, gateway, token, 'GET', '/channel/list');
    const channel = channels.find(
      (c: { name: string }) => c.name === channelName,
    );
    await publishFixture(request, gateway, token, 'POST', '/device', {
      channel_id: channel.id,
      device_name: deviceName,
      device_type: 'iec104',
      driver_config: { ca: 1 },
    });
    const [device] = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/${channel.id}/sub-devices`,
    );
    for (let i = 0; i < 8; i++) {
      const key = String.fromCodePoint(65 + i);
      await publishFixture(request, gateway, token, 'POST', '/point', {
        device_id: device.id,
        name: key,
        key,
        type: 1,
        data_type: 0,
        access_mode: 0,
        unit: null,
        min_value: null,
        max_value: null,
        transform_data_type: null,
        transform_scale: null,
        transform_offset: null,
        transform_negate: false,
        driver_config: { ioa: 100 + i, typeId: 1 },
      });
    }
    await publishFixture(
      request,
      gateway,
      token,
      'PUT',
      '/channel/change-status',
      {
        id: channel.id,
        status: 0,
      },
    );
    const records: Array<{ base?: string; keys: string[]; version: string }> =
      [];
    const delayed = new Set<string>();
    const releases: Array<() => void> = [];
    await page.routeWebSocket('**/api/ws/monitor', (client) => {
      const server = client.connectToServer();
      server.onMessage((raw) => {
        if (typeof raw === 'string') {
          const frame = JSON.parse(raw);
          if (frame.type === 'batch') {
            for (const msg of frame.messages as WsMonitorView[]) {
              if (msg.type !== 'fragment')
                throw new Error('Unexpected data frame');
              const { header } = msg;
              const keys = msg.changes.flatMap((c) =>
                c.op === 'upsert' && c.scope === 'telemetry'
                  ? [c.sample.point_key]
                  : [],
              );
              if (header.transfer.kind === 'snapshot' && keys.length === 8) {
                records.push({ version: header.version, keys });
                delayed.add(frame.sequence);
              } else if (header.transfer.kind === 'delta') {
                records.push({
                  version: header.version,
                  base: header.transfer.base_version,
                  keys,
                });
                if (records.length === 2) delayed.add(frame.sequence);
              }
            }
          }
        }
        client.send(raw);
      });
      client.onMessage((raw) => {
        if (typeof raw === 'string') {
          const msg = JSON.parse(raw);
          if (msg.type === 'ack' && delayed.delete(msg.sequence)) {
            expect(msg.receipts).toHaveLength(1);
            expect(msg.receipts[0]).toMatchObject({
              state: 'applied',
              part: 0,
            });
            releases.push(() => server.send(raw));
            return;
          }
        }
        server.send(raw);
      });
    });
    await loginInBrowser(page, gateway.origin, 'system_admin', password);
    await page.goto(`${gateway.origin}/#/maintenance/monitor`);
    await page.getByRole('combobox').nth(0).press('ArrowDown');
    await page
      .locator('.ant-select-dropdown:visible')
      .getByText(channelName, { exact: true })
      .click();
    await page.getByRole('combobox').nth(1).press('ArrowDown');
    await page
      .locator('.ant-select-dropdown:visible')
      .getByText(deviceName, { exact: true })
      .click();
    await expect.poll(() => releases.length).toBe(1);
    peer.stdin.write('A');
    await expect.poll(() => log).toContain('published A');
    peer.stdin.write('B');
    await expect.poll(() => log).toContain('published B');
    expect(records).toHaveLength(1);
    const baselineAck = releases[0];
    if (!baselineAck) throw new Error('Missing real baseline ACK');
    baselineAck();
    await expect.poll(() => releases.length).toBe(2);
    expect(records[1]?.base).toBe(records[0]?.version);
    expect(records[1]?.keys.toSorted()).toEqual(['A', 'B']);
    await expect(
      page.locator('tr').filter({ has: page.getByText('A', { exact: true }) }),
    ).toContainText('true');
    peer.stdin.write('C');
    await expect.poll(() => log).toContain('published C');
    expect(records).toHaveLength(2);
    const deltaAck = releases[1];
    if (!deltaAck) throw new Error('Missing real delta ACK');
    deltaAck();
    await expect.poll(() => records.length).toBe(3);
    expect(records[2]?.base).toBe(records[1]?.version);
    expect(records[2]?.keys).toEqual(['C']);
    await expect(
      page.locator('tr').filter({ has: page.getByText('C', { exact: true }) }),
    ).toContainText('true');
  } finally {
    peer.stdin.end();
    peer.kill('SIGTERM');
    await closed;
  }
});
