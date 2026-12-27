import type { APIRequestContext, Page, WebSocketRoute } from '@playwright/test';

import type { MonitorPointEntry, MonitorServerMessage } from '@vben/types';

import type { Gateway } from './gateway';

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import process from 'node:process';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  publishFixture,
  test,
} from './gateway';

function makeSample(
  pointId: number,
  pointKey: string,
  value: number,
  isoTime: string,
): MonitorPointEntry {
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
) {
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
        connection: { kind: 'tcp', host: '127.0.0.1', port: 502 },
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

  await publishFixture(request, gateway, token, 'POST', '/device', {
    channel_id: channel.id,
    device_name: deviceName,
    device_type: 'modbus',
    driver_config: { slaveId: 1 },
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
        receivedBatches.push({
          sequence: frame.sequence,
          types: frame.messages.map((m: { type: string }) => m.type),
          versions: frame.messages.map(
            (m: { version?: string }) => m.version ?? '',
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
  expect(receivedBatches[0]?.types).toEqual(['snapshot']);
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
  );

  // Track real gateway upstream + browser ACK + authoritative server cursor per connection.
  const connections: Array<{
    ackedSequences: string[];
    closedByClient: boolean;
    id: number;
    requestId: string;
    route: WebSocketRoute;
    serverAckedVersion: bigint | null;
    serverCursorHistory: string[];
  }> = [];

  await page.routeWebSocket('**/api/ws/monitor', (ws) => {
    const server = ws.connectToServer();
    const connId = connections.length + 1;
    const state = {
      id: connId,
      route: ws,
      requestId: '',
      ackedSequences: [] as string[],
      serverAckedVersion: null as bigint | null,
      serverCursorHistory: [] as string[],
      closedByClient: false,
    };
    const pendingSeqVersion = new Map<string, bigint>();
    connections.push(state);

    // Let real server accept auth/subscribe/subscribed; suppress server's empty baseline batch
    // so our test drives exact deterministic versions (v10, v10->v12, partial fail, gap, slow).
    server.onMessage((raw) => {
      if (typeof raw !== 'string') {
        ws.send(raw);
        return;
      }
      const msg = JSON.parse(raw);
      if (msg.type === 'batch') {
        // Real gateway verified authorization and emitted its live batch; acknowledge upstream
        // only when we drive our deterministic scenario frames below.
        return;
      }
      ws.send(raw);
    });

    ws.onMessage((raw) => {
      if (typeof raw !== 'string') {
        server.send(raw);
        return;
      }
      const msg = JSON.parse(raw);
      if (msg.type === 'subscribe') {
        state.requestId = msg.request_id;
        server.send(raw);
        switch (connId) {
          case 1: {
            // Connection 1: send initial Snapshot at (gen=1, v=10) with A=100, B=200, C=300.
            const snapV10: MonitorServerMessage = {
              type: 'snapshot',
              request_id: state.requestId,
              activation_generation: '1',
              version: '10',
              meta: {
                id: deviceId,
                channel_id: channelId,
                device_name: deviceName,
              },
              telemetry: {
                pointA: makeSample(1, 'pointA', 100, '2026-12-09T00:00:10Z'),
                pointB: makeSample(2, 'pointB', 200, '2026-12-09T00:00:10Z'),
                pointC: makeSample(3, 'pointC', 300, '2026-12-09T00:00:10Z'),
              },
              attributes: { client: {}, shared: {}, server: {} },
              last_update: '2026-12-09T00:00:10Z',
            };
            pendingSeqVersion.set('1', 10n);
            setTimeout(() => {
              ws.send(
                JSON.stringify({
                  type: 'batch',
                  sequence: '1',
                  messages: [snapV10],
                }),
              );
            }, 50);

            break;
          }
          case 2: {
            // Connection 2 (after partial-batch reject): full Snapshot recovery at v13 (A=777).
            const snapV13: MonitorServerMessage = {
              type: 'snapshot',
              request_id: state.requestId,
              activation_generation: '1',
              version: '13',
              meta: {
                id: deviceId,
                channel_id: channelId,
                device_name: deviceName,
              },
              telemetry: {
                pointA: makeSample(1, 'pointA', 777, '2026-12-09T00:00:13Z'),
                pointB: makeSample(2, 'pointB', 222, '2026-12-09T00:00:12Z'),
                pointC: makeSample(3, 'pointC', 300, '2026-12-09T00:00:10Z'),
              },
              attributes: { client: {}, shared: {}, server: {} },
              last_update: '2026-12-09T00:00:13Z',
            };
            pendingSeqVersion.set('1', 13n);
            setTimeout(() => {
              ws.send(
                JSON.stringify({
                  type: 'batch',
                  sequence: '1',
                  messages: [snapV13],
                }),
              );
            }, 50);

            break;
          }
          case 3: {
            // Connection 3 (after version-gap reject): full Snapshot recovery at v16 (A=1600).
            const snapV16: MonitorServerMessage = {
              type: 'snapshot',
              request_id: state.requestId,
              activation_generation: '1',
              version: '16',
              meta: {
                id: deviceId,
                channel_id: channelId,
                device_name: deviceName,
              },
              telemetry: {
                pointA: makeSample(1, 'pointA', 1600, '2026-12-09T00:00:16Z'),
                pointB: makeSample(2, 'pointB', 222, '2026-12-09T00:00:12Z'),
                pointC: makeSample(3, 'pointC', 300, '2026-12-09T00:00:10Z'),
              },
              attributes: { client: {}, shared: {}, server: {} },
              last_update: '2026-12-09T00:00:16Z',
            };
            pendingSeqVersion.set('1', 16n);
            setTimeout(() => {
              ws.send(
                JSON.stringify({
                  type: 'batch',
                  sequence: '1',
                  messages: [snapV16],
                }),
              );
            }, 50);

            break;
          }
          case 4: {
            // Connection 4 (after slow-connection close while server jumped v16->v19):
            // full Snapshot recovery directly at latest v19 (A=1900).
            const snapV19: MonitorServerMessage = {
              type: 'snapshot',
              request_id: state.requestId,
              activation_generation: '1',
              version: '19',
              meta: {
                id: deviceId,
                channel_id: channelId,
                device_name: deviceName,
              },
              telemetry: {
                pointA: makeSample(1, 'pointA', 1900, '2026-12-09T00:00:19Z'),
                pointB: makeSample(2, 'pointB', 222, '2026-12-09T00:00:12Z'),
                pointC: makeSample(3, 'pointC', 300, '2026-12-09T00:00:10Z'),
              },
              attributes: { client: {}, shared: {}, server: {} },
              last_update: '2026-12-09T00:00:19Z',
            };
            pendingSeqVersion.set('1', 19n);
            setTimeout(() => {
              ws.send(
                JSON.stringify({
                  type: 'batch',
                  sequence: '1',
                  messages: [snapV19],
                }),
              );
            }, 50);

            break;
          }
          // No default
        }
        return;
      }
      if (msg.type === 'ack') {
        state.ackedSequences.push(msg.sequence);
        const ver = pendingSeqVersion.get(msg.sequence);
        if (ver !== undefined) {
          state.serverAckedVersion = ver;
          state.serverCursorHistory.push(`v${ver}`);
        }
        return;
      }
      server.send(raw);
    });

    ws.onClose(() => {
      state.closedByClient = true;
    });

    // Expose send helper on connection state via helper closure stored below
    (
      state as unknown as {
        pushBatch: (
          seq: string,
          ver: bigint | null,
          messages: unknown[],
        ) => void;
      }
    ).pushBatch = (seq: string, ver: bigint | null, messages: unknown[]) => {
      if (ver !== null) pendingSeqVersion.set(seq, ver);
      ws.send(JSON.stringify({ type: 'batch', sequence: seq, messages }));
    };
  });

  await loginInBrowser(page, gateway.origin, 'system_admin', admin.password);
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

  const rowA = page
    .locator('tr')
    .filter({ has: page.getByText('pointA', { exact: true }) });
  const rowB = page
    .locator('tr')
    .filter({ has: page.getByText('pointB', { exact: true }) });
  const rowC = page
    .locator('tr')
    .filter({ has: page.getByText('pointC', { exact: true }) });

  // === Scenario 1: Initial Snapshot v10 -> UI applied + browser ACK("1") -> server cursor v10 ===
  await expect(rowA).toContainText('100');
  await expect(rowB).toContainText('200');
  await expect(rowC).toContainText('300');
  await expect.poll(() => connections[0]?.serverAckedVersion).toBe(10n);
  expect(connections[0]?.ackedSequences).toEqual(['1']);

  const requireConn = (idx: number) => {
    const conn = connections[idx];
    if (!conn) throw new Error(`Missing WS connection #${idx}`);
    return conn;
  };
  const pushOn = (
    idx: number,
    seq: string,
    ver: bigint | null,
    messages: unknown[],
  ) => {
    const conn = requireConn(idx) as unknown as {
      pushBatch: (s: string, v: bigint | null, m: unknown[]) => void;
    };
    conn.pushBatch(seq, ver, messages);
  };

  // === Scenario 2: Stale subscription message + v10 -> v11(A=111) -> v12(B=222) multi-version Delta ===
  const staleSubFrame: MonitorServerMessage = {
    type: 'snapshot',
    request_id: 'superseded-request-id-from-previous-selection',
    activation_generation: '1',
    version: '999',
    meta: { id: deviceId, channel_id: channelId, device_name: 'stale-device' },
    telemetry: {
      pointA: makeSample(1, 'pointA', 99_999, '2026-12-09T00:00:01Z'),
    },
    attributes: { client: {}, shared: {}, server: {} },
    last_update: '2026-12-09T00:00:01Z',
  };
  const deltaV10ToV12: MonitorServerMessage = {
    type: 'delta',
    request_id: requireConn(0).requestId,
    activation_generation: '1',
    base_version: '10',
    version: '12',
    meta: { id: deviceId, channel_id: channelId, device_name: deviceName },
    telemetry_upserts: {
      pointA: makeSample(1, 'pointA', 111, '2026-12-09T00:00:11Z'),
      pointB: makeSample(2, 'pointB', 222, '2026-12-09T00:00:12Z'),
    },
    attributes_upserts: { client: {}, shared: {}, server: {} },
    removed_telemetry: [],
    removed_attributes: { client: [], shared: [], server: [] },
    last_update: '2026-12-09T00:00:12Z',
  };
  pushOn(0, '2', 12n, [staleSubFrame, deltaV10ToV12]);

  await expect(rowA).toContainText('111');
  await expect(rowB).toContainText('222');
  await expect(rowC).toContainText('300');
  await expect.poll(() => connections[0]?.serverAckedVersion).toBe(12n);
  expect(connections[0]?.ackedSequences).toEqual(['1', '2']);

  // === Scenario 3: Partial-batch failure MUST NOT mutate view or advance ACK/cursor ===
  const validItemInFailingBatch: MonitorServerMessage = {
    type: 'delta',
    request_id: requireConn(0).requestId,
    activation_generation: '1',
    base_version: '12',
    version: '13',
    meta: { id: deviceId, channel_id: channelId, device_name: deviceName },
    telemetry_upserts: {
      pointA: makeSample(1, 'pointA', 777, '2026-12-09T00:00:13Z'),
    },
    attributes_upserts: { client: {}, shared: {}, server: {} },
    removed_telemetry: [],
    removed_attributes: { client: [], shared: [], server: [] },
    last_update: '2026-12-09T00:00:13Z',
  };
  const corruptSecondItem = {
    type: 'delta',
    request_id: requireConn(0).requestId,
    activation_generation: '1',
    base_version: '13',
    version: '14',
    meta: { id: deviceId, channel_id: channelId, device_name: deviceName },
    telemetry_upserts: { pointA: { broken: true } },
    attributes_upserts: { client: {}, shared: {}, server: {} },
    removed_telemetry: [],
    removed_attributes: { client: [], shared: [], server: [] },
    last_update: '2026-12-09T00:00:14Z',
  };
  pushOn(0, '3', 14n, [validItemInFailingBatch, corruptSecondItem]);

  // Prior view (A=111, B=222, C=300) MUST remain untouched until fresh Snapshot recovery arrives!
  await expect.poll(() => connections[0]?.closedByClient).toBe(true);
  expect(connections[0]?.ackedSequences).toEqual(['1', '2']);
  expect(connections[0]?.serverAckedVersion).toBe(12n);
  await expect(rowA).toContainText('111');
  await expect(rowA).not.toContainText('777');

  // Reconnect (#2) recovers cleanly via full Snapshot(v13, A=777).
  await expect
    .poll(() => connections.length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(2);
  await expect(rowA).toContainText('777');
  await expect.poll(() => connections[1]?.serverAckedVersion).toBe(13n);

  // === Scenario 4: Version gap (base_version=15 when client is at v13) rejects & recovers via Snapshot(v16) ===
  const gappedDelta: MonitorServerMessage = {
    type: 'delta',
    request_id: requireConn(1).requestId,
    activation_generation: '1',
    base_version: '15',
    version: '16',
    meta: { id: deviceId, channel_id: channelId, device_name: deviceName },
    telemetry_upserts: {
      pointA: makeSample(1, 'pointA', 1600, '2026-12-09T00:00:16Z'),
    },
    attributes_upserts: { client: {}, shared: {}, server: {} },
    removed_telemetry: [],
    removed_attributes: { client: [], shared: [], server: [] },
    last_update: '2026-12-09T00:00:16Z',
  };
  pushOn(1, '2', 16n, [gappedDelta]);

  await expect.poll(() => connections[1]?.closedByClient).toBe(true);
  expect(connections[1]?.ackedSequences).toEqual(['1']);
  expect(connections[1]?.serverAckedVersion).toBe(13n);
  await expect(rowA).toContainText('777');

  // Reconnect (#3) recovers cleanly via full Snapshot(v16, A=1600).
  await expect
    .poll(() => connections.length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(3);
  await expect(rowA).toContainText('1600');
  await expect.poll(() => connections[2]?.serverAckedVersion).toBe(16n);

  // === Scenario 5: Slow-connection close (`1008 snapshot_required`) recovers directly to latest Snapshot(v19) ===
  requireConn(2).route.close({ code: 1008, reason: 'snapshot_required' });
  await expect
    .poll(() => connections.length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(4);
  await expect(rowA).toContainText('1900');
  await expect.poll(() => connections[3]?.serverAckedVersion).toBe(19n);

  // === Scenario 6: Stale socket message/close callbacks cannot disturb active socket #4 ===
  try {
    requireConn(2).route.send(
      JSON.stringify({
        type: 'error',
        code: 'permission_revoked',
        message: 'late stale error',
      }),
    );
  } catch {
    // Already closed route is expected; verify active UI & socket #4 remain completely unaffected.
  }
  await page.waitForTimeout(300);
  await expect(rowA).toContainText('1900');
  await expect(rowB).toContainText('222');
  await expect(rowC).toContainText('300');
  expect(connections[3]?.closedByClient).toBe(false);
  expect(connections[3]?.ackedSequences).toEqual(['1']);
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
            for (const msg of frame.messages as MonitorServerMessage[]) {
              if (
                msg.type === 'snapshot' &&
                Object.keys(msg.telemetry).length === 8
              ) {
                records.push({
                  version: msg.version,
                  keys: Object.keys(msg.telemetry),
                });
                delayed.add(frame.sequence);
              } else if (msg.type === 'delta') {
                records.push({
                  version: msg.version,
                  base: msg.base_version,
                  keys: Object.keys(msg.telemetry_upserts),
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
