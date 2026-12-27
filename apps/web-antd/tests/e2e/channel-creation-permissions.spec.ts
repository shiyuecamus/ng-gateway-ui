import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import process from 'node:process';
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
import { startNativePeer } from './modbus-peer';

const peerPath = process.env.NG_MODBUS_REFERENCE_PEER;
test.skip(!peerPath, 'The independent libmodbus 3.2.0 peer is required');

test('creating an enabled channel requires activation authority before storage and field I/O', async ({
  gateway,
  request,
}) => {
  if (!peerPath) throw new Error('Missing independent Modbus peer');
  const peers = Object.fromEntries(
    ['refused', 'disabled', 'default', 'enabled'].map((name) => [
      name,
      startNativePeer(peerPath),
    ]),
  );
  try {
    const ports = new Map<string, number>();
    for (const [name, peer] of Object.entries(peers))
      ports.set(name, await peer.ready());
    const admin = await initializeAdmin(request, gateway);
    let adminToken = admin.token;
    await installNativeArtifact(
      request,
      gateway,
      adminToken,
      'driver',
      'ng_driver_modbus',
    );
    const drivers = await api(
      request,
      gateway,
      adminToken,
      'GET',
      '/driver/list',
    );
    const driver = drivers.find(
      (row: { driverType: string }) => row.driverType === 'modbus',
    );
    expect(driver).toBeTruthy();
    const roleCode = 'CHANNEL_CREATOR_FIXTURE';
    await api(request, gateway, adminToken, 'POST', '/role', {
      name: 'Channel creator',
      code: roleCode,
      type: 1,
    });
    const rolePage = await api(
      request,
      gateway,
      adminToken,
      'GET',
      `/role/page?code=${roleCode}`,
    );
    const role = rolePage.records[0];
    const rolePolicy = `/role/${role.id}/permissions`;
    const grant = (scope: string) => ({
      kind: 'scope',
      resource: scope,
      operation: 'access',
    });
    await api(request, gateway, adminToken, 'PUT', rolePolicy, [
      grant('channel:create'),
    ]);
    const username = 'test_channel_creator';
    const initial = `Initial channel fixture ${randomUUID()}`;
    const password = `Changed channel fixture ${randomUUID()}`;
    await api(request, gateway, adminToken, 'POST', '/user', {
      username,
      password: initial,
      nickname: 'Creator',
    });
    const userPage = await api(
      request,
      gateway,
      adminToken,
      'GET',
      `/user/page?username=${username}`,
    );
    const user = userPage.records[0];
    await api(request, gateway, adminToken, 'PUT', `/user/${user.id}/roles`, [
      role.id,
    ]);
    const login = async (secret: string) => {
      const response = await request.post(`${gateway.origin}/api/auth/login`, {
        headers: { 'X-Gateway-Contract': 'boot' },
        data: { username, password: secret, request_id: randomUUID() },
      });
      expect(response.status()).toBe(200);
      const body = await response.json();
      return String(body.data.token);
    };
    await api(request, gateway, await login(initial), 'PUT', '/auth/password', {
      old_password: initial,
      new_password: password,
    });
    let operator = await login(password);
    const forbiddenDirectory = await request.get(
      `${gateway.origin}/api/northward-sub/device-tree`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${operator}`,
        },
      },
    );
    expect(forbiddenDirectory.status()).toBe(403);
    const forbiddenLifecycle = await request.get(
      `${gateway.origin}/api/system/lifecycle`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${operator}`,
        },
      },
    );
    expect(forbiddenLifecycle.status()).toBe(403);
    const create = async (name: string, target: string, status?: number) =>
      request.post(
        `${gateway.origin}/api/channel?request_id=${randomUUID()}&expected=new`,
        {
          headers: {
            'X-Gateway-Contract': 'boot',
            Authorization: `Bearer ${operator}`,
          },
          data: {
            name,
            driver_id: driver.id,
            collection_type: 1,
            period: 500,
            report_type: 1,
            connection_policy: {
              connect_timeout_ms: '1000',
              read_timeout_ms: '1000',
              write_timeout_ms: '1000',
            },
            driver_config: {
              connection: {
                kind: 'tcp',
                host: '127.0.0.1',
                port: ports.get(target),
              },
              byteOrder: 0,
              wordOrder: 0,
            },
            ...(status === undefined ? {} : { status }),
          },
        },
      );
    const known = () =>
      api(request, gateway, adminToken, 'GET', '/channel/list');
    const peerFor = (name: string) => {
      const peer = peers[name];
      if (!peer) throw new Error('Unregistered peer');
      return peer;
    };
    const readCount = (name: string) =>
      peerFor(name)
        .rows()
        .filter((row) => row.function === 3).length;
    const connections = (name: string) =>
      peerFor(name)
        .rows()
        .filter((row) => Number(row.active) > 0 || 'function' in row).length;
    for (const [name, status] of [
      ['denied-default', undefined],
      ['denied-enabled', 0],
    ] as const) {
      const rejection = await create(name, 'refused', status);
      expect(rejection.status()).toBe(403);
    }
    expect(await known()).toEqual([]);
    const install = async (name: string, status?: number) => {
      const created = await create(name, name, status);
      expect(created.status(), await created.text()).toBe(200);
      const receipt = await created.json();
      expect(receipt.data.channels).toMatchObject([
        { expected: null, target: '1' },
      ]);
      const knownChannels = await known();
      expect(knownChannels.some((c: { name: string }) => c.name === name)).toBe(
        false,
      );
      const draft = receipt.data;
      const original = new URL(created.url()).searchParams.get('request_id');
      if (!original) throw new Error('Missing issued preview request');
      const cross = await request.delete(
        `${gateway.origin}/api/commissioning/edits/${draft.draft_id}/previews/${
          draft.preview_id
        }?request_id=${original}`,
        {
          headers: {
            'X-Gateway-Contract': 'boot',
            Authorization: `Bearer ${adminToken}`,
            Origin: gateway.origin,
          },
        },
      );
      expect(cross.status(), await cross.text()).toBe(404);
      const change_id = randomUUID();
      const committed = await api(
        request,
        gateway,
        operator,
        'POST',
        '/commissioning/changes',
        {
          change_id,
          draft_id: draft.draft_id,
          draft_rev: draft.draft_rev,
          preview_id: draft.preview_id,
          preview_digest: draft.preview_digest,
          confirmed_reconnect_channels: [],
        },
      );
      expect(committed.channels).toMatchObject([
        { desired: '1', target_revision: '1' },
      ]);
      expect(committed.evidence).toBe('summary');
      const submittedChange = await api(
        request,
        gateway,
        operator,
        'GET',
        `/commissioning/changes/${change_id}`,
      );
      expect(submittedChange.change_id).toBe(change_id);
      const channels = await known();
      const channel = channels.find(
        (row: { name: string }) => row.name === name,
      );
      expect(channel.status).toBe(status ?? 0);
      await publishFixture(request, gateway, adminToken, 'POST', '/device', {
        channel_id: channel.id,
        device_name: `Meter ${name}`,
        device_type: 'modbus',
        driver_config: { slaveId: 1 },
      });
      const [device] = await api(
        request,
        gateway,
        adminToken,
        'GET',
        `/channel/${channel.id}/sub-devices`,
      );
      await publishFixture(request, gateway, adminToken, 'POST', '/point', {
        device_id: device.id,
        name: 'Register',
        key: `r-${name}`,
        type: 1,
        data_type: 4,
        access_mode: 0,
        transform_negate: false,
        driver_config: { functionCode: 3, address: 11, quantity: 1 },
      });
    };
    await install('disabled', 1);
    await api(request, gateway, adminToken, 'PUT', rolePolicy, [
      grant('channel:create'),
      grant('channel:write'),
    ]);
    operator = await login(password);
    await install('default');
    await install('enabled', 0);
    for (const name of ['default', 'enabled'])
      await expect
        .poll(() => readCount(name), { timeout: 15_000 })
        .toBeGreaterThan(0);
    expect(connections('refused')).toBe(0);
    expect(connections('disabled')).toBe(0);
    await api(request, gateway, adminToken, 'PUT', rolePolicy, [
      grant('channel:write'),
    ]);
    operator = await login(password);
    const lackingCreate = await create('write-without-create', 'refused', 1);
    expect(lackingCreate.status()).toBe(403);
    let before: number[] = [];
    await gateway.restart(undefined, () => {
      const db = new DatabaseSync(
        resolve(gateway.directory, 'data/ng-gateway.db'),
        { readOnly: true },
      );
      try {
        expect(
          db.prepare('SELECT name,status FROM channel ORDER BY name').all(),
        ).toEqual([
          { name: 'default', status: 0 },
          { name: 'disabled', status: 1 },
          { name: 'enabled', status: 0 },
        ]);
      } finally {
        db.close();
      }
      before = ['default', 'enabled'].map((name) => readCount(name));
    });
    adminToken = await loginAdmin(request, gateway, admin.password);
    expect(await known()).toHaveLength(3);
    for (const [i, name] of ['default', 'enabled'].entries())
      await expect
        .poll(() => readCount(name), { timeout: 15_000 })
        .toBeGreaterThan(before[i] ?? 0);
    expect(connections('refused')).toBe(0);
    expect(connections('disabled')).toBe(0);
  } finally {
    await Promise.all(Object.values(peers).map((peer) => peer.stop()));
  }
});
