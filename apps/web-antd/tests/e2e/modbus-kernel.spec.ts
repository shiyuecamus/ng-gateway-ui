import type { Socket } from 'node:net';

import type { DeviceUpdateRequest } from '../../src/api/generated/device-update-request';
import type { PointUpdateRequest } from '../../src/api/generated/point-update-request';

import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { stat, writeFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { resolve } from 'node:path';
import process from 'node:process';

import { expect } from '@playwright/test';

import { channelUpdateRequest } from '../../src/api/core/channel-update';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  test,
} from './gateway';

const peerPath = process.env.NG_MODBUS_REFERENCE_PEER;
test.skip(
  !peerPath,
  'Requires the digest-qualified independent native libmodbus peer',
);

function startNativePeer(binary: string) {
  const child = spawn(binary, [], { stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = new Promise<void>((done) => {
    child.once('close', () => done());
  });
  let output = '';
  child.on('error', (error) => {
    output += `${error.message}\n`;
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (value: Buffer) => {
      output += value.toString();
    });
  }
  const rows = (): Record<string, unknown>[] =>
    output
      .split('\n')
      .slice(0, -1)
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line));
  const readiness = () => rows().find((row) => typeof row.port === 'number');
  return {
    rows,
    async ready() {
      await expect
        .poll(readiness, { message: 'independent libmodbus listener' })
        .toMatchObject({ library: '3.2.0', mode: 'tcp' });
      const port = readiness()?.port;
      if (typeof port !== 'number') throw new Error('Native peer has no port');
      return port;
    },
    async stop() {
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGTERM');
      await closed;
      return output;
    },
  };
}

async function withholdWriteAcknowledgement(peerPort: number) {
  const sockets = new Set<Socket>();
  let withheld = 0;
  const server = createServer((client) => {
    const upstream = createConnection(peerPort, '127.0.0.1');
    sockets.add(client);
    sockets.add(upstream);
    for (const [socket, other] of [
      [client, upstream],
      [upstream, client],
    ] as const) {
      socket.once('close', () => {
        sockets.delete(socket);
        other.destroy();
      });
      socket.once('error', () => socket.destroy());
    }
    client.pipe(upstream);
    let pending = Buffer.alloc(0);
    upstream.on('data', (data: Buffer) => {
      pending = Buffer.concat([pending, data]);
      while (pending.length >= 6) {
        const payload = pending.readUInt16BE(4);
        if (payload < 2 || payload > 254) {
          upstream.destroy(new Error('Invalid reply from the native peer'));
          return;
        }
        const length = 6 + payload;
        if (pending.length < length) return;
        const frame = pending.subarray(0, length);
        pending = pending.subarray(length);
        // The actual native library has completed its register mutation here.
        if (frame[7] === 6) withheld++;
        else client.write(frame);
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const bound = server.address();
  if (!bound || typeof bound === 'string') throw new Error('No relay port');
  return {
    port: bound.port,
    withheld: () => withheld,
    async stop() {
      const closed = once(server, 'close');
      server.close();
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}

for (const order of [0, 1]) {
  test(`Modbus order ${order} closes native collection, governed point/action writes and readbacks`, async ({
    gateway,
    page,
    request,
  }, testInfo) => {
    test.setTimeout(120_000);
    if (!peerPath) throw new Error('Missing native libmodbus peer');
    const peer = startNativePeer(peerPath);
    const { rows } = peer;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      const port = await peer.ready();
      const { token, password } = await initializeAdmin(request, gateway);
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
      const headers = {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
      };
      const configuration = {
        name: `modbus-${order}-native`,
        driverId: driver.id,
        status: 1,
        collectionType: 1 as const,
        period: 500,
        reportType: 0 as const,
        connectionPolicy: {
          connectTimeoutMs: 3000,
          readTimeoutMs: 3000,
          writeTimeoutMs: 1000,
        },
        driverConfig: {
          connection: { kind: 'tcp', host: 'localhost', port },
          byteOrder: order,
          wordOrder: order,
          maxBatchRegisters: 125,
          maxGapRegisters: 0,
          maxGapBits: 0,
          maxPendingOperations: 32,
          maxPendingBytes: 33_554_432,
        },
      };
      const retired = await request.post(`${gateway.origin}/api/channel`, {
        headers,
        data: {
          ...configuration,
          driverConfig: { ...configuration.driverConfig, tcpPoolSize: 2 },
        },
      });
      expect(retired.status(), await retired.text()).toBe(422);
      await api(request, gateway, token, 'POST', '/channel', configuration);
      const channels = await api(
        request,
        gateway,
        token,
        'GET',
        '/channel/list',
      );
      const channel = channels.find(
        (entry: { name: string }) => entry.name === configuration.name,
      );
      const channelUpdate = channelUpdateRequest(channel.id, configuration);
      const oldChannelField = await request.put(
        `${gateway.origin}/api/channel`,
        {
          headers,
          data: { ...channelUpdate, driverId: channel.driverId },
        },
      );
      expect(oldChannelField.status(), await oldChannelField.text()).toBe(400);
      expect(
        await api(request, gateway, token, 'PUT', '/channel', channelUpdate),
      ).toBe(true);
      await api(request, gateway, token, 'POST', '/device', {
        channelId: channel.id,
        deviceName: 'Independent native Modbus memory',
        deviceType: 'libmodbus-oracle',
        driverConfig: { slaveId: 1 },
      });
      const [device] = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/${channel.id}/sub-devices`,
      );
      const deviceUpdate: DeviceUpdateRequest = {
        id: device.id,
        channel_id: channel.id,
        device_name: device.deviceName,
        device_type: device.deviceType,
      };
      const devicePath = `/device/detail/${device.id}`;
      const beforeDevice = await api(
        request,
        gateway,
        token,
        'GET',
        devicePath,
      );
      expect(
        await api(request, gateway, token, 'PUT', '/device', deviceUpdate),
      ).toBe(true);
      const invalidDevice = await request.put(`${gateway.origin}/api/device`, {
        headers,
        data: { ...deviceUpdate, driver_config: null },
      });
      expect(invalidDevice.status(), await invalidDevice.text()).toBe(422);
      const oldDeviceField = await request.put(`${gateway.origin}/api/device`, {
        headers,
        data: { ...deviceUpdate, status: 1 },
      });
      expect(oldDeviceField.status(), await oldDeviceField.text()).toBe(400);
      expect(await api(request, gateway, token, 'GET', devicePath)).toEqual(
        beforeDevice,
      );
      const base = {
        deviceId: device.id,
        type: 1,
        minValue: null,
        maxValue: null,
        unit: null,
        transformDataType: null,
        transformScale: null,
        transformOffset: null,
        transformNegate: false,
        accessMode: 0,
      };
      for (const point of [
        {
          name: 'Scaled original register',
          key: 'modbus-scaled',
          dataType: 4,
          transformDataType: 10,
          transformScale: 2,
          accessMode: 2,
          driverConfig: { functionCode: 3, address: 10, quantity: 1 },
        },
        {
          name: 'Same register alias',
          key: 'modbus-alias',
          dataType: 4,
          driverConfig: { functionCode: 3, address: 10, quantity: 1 },
        },
        {
          name: 'Native action register',
          key: 'modbus-action-register',
          dataType: 4,
          driverConfig: { functionCode: 3, address: 13, quantity: 1 },
        },
        {
          name: 'Native multiple registers',
          key: 'modbus-multiple',
          dataType: 6,
          driverConfig: { functionCode: 3, address: 20, quantity: 2 },
        },
        {
          name: 'Native single coil',
          key: 'modbus-coil',
          dataType: 0,
          driverConfig: { functionCode: 1, address: 10, quantity: 1 },
        },
        {
          name: 'Native coil range readback',
          key: 'modbus-coils',
          dataType: 0,
          driverConfig: { functionCode: 1, address: 30, quantity: 1 },
        },
      ])
        await api(request, gateway, token, 'POST', '/point', {
          ...base,
          ...point,
        });
      const configured = await api(
        request,
        gateway,
        token,
        'GET',
        '/point/list',
      );
      const alias = configured.find(
        (entry: { key: string }) => entry.key === 'modbus-alias',
      );
      expect(alias).toBeTruthy();
      const pointPath = `/point/detail/${alias.id}`;
      const pointUpdate: PointUpdateRequest = {
        id: alias.id,
        device_id: device.id,
        name: alias.name,
        key: alias.key,
        type: alias.type,
        data_type: alias.dataType,
        access_mode: alias.accessMode,
        transform_negate: false,
        driver_config: alias.driverConfig,
      };
      for (const [change, currentUnit] of [
        [{ ...pointUpdate, unit: 'C' }, 'C'],
        [pointUpdate, 'C'],
        [{ ...pointUpdate, unit: null }, null],
      ] as const) {
        expect(
          await api(request, gateway, token, 'PUT', '/point', change),
        ).toBe(true);
        const updated = await api(request, gateway, token, 'GET', pointPath);
        expect(updated.unit).toBe(currentUnit);
      }
      const invalid = await request.post(`${gateway.origin}/api/point`, {
        headers,
        data: {
          ...base,
          name: 'Invalid scalar width',
          key: 'invalid',
          dataType: 9,
          driverConfig: { functionCode: 3, address: 65_535, quantity: 3 },
        },
      });
      expect(invalid.status(), await invalid.text()).toBe(422);
      const inputs = [
        {
          name: 'Single coil',
          key: 'coil',
          dataType: 0,
          driverConfig: { functionCode: 5, address: 10, quantity: 1 },
        },
        {
          name: 'Single register',
          key: 'register',
          dataType: 4,
          driverConfig: { functionCode: 6, address: 13, quantity: 1 },
        },
        {
          name: 'Multiple coils',
          key: 'coils',
          dataType: 0,
          driverConfig: { functionCode: 15, address: 30, quantity: 9 },
        },
        {
          name: 'Multiple registers',
          key: 'registers',
          dataType: 6,
          driverConfig: { functionCode: 16, address: 20, quantity: 2 },
        },
      ].map((input) => ({
        required: true,
        defaultValue: null,
        minValue: null,
        maxValue: null,
        transformDataType: null,
        transformScale: null,
        transformOffset: null,
        transformNegate: false,
        ...input,
      }));
      await api(request, gateway, token, 'POST', '/action', {
        deviceId: device.id,
        name: 'Original native write services',
        command: 'native-writes',
        inputs,
      });
      await api(request, gateway, token, 'PUT', '/channel/change-status', {
        id: channel.id,
        status: 0,
      });
      await expect
        .poll(async () => {
          const detail = await api(
            request,
            gateway,
            token,
            'GET',
            `/channel/detail/${channel.id}`,
          );
          return (
            detail.configuration?.state === 'active' &&
            detail.configuration.appliedRevision ===
              detail.configuration.desiredRevision &&
            detail.connectionState?.phase === 'Connected'
          );
        })
        .toBe(true);
      const active = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/detail/${channel.id}`,
      );
      const points = await api(request, gateway, token, 'GET', '/point/list');
      const point = points.find(
        (entry: { key: string }) => entry.key === 'modbus-scaled',
      );
      const [action] = await api(
        request,
        gateway,
        token,
        'GET',
        `/action/by-device/${device.id}`,
      );
      await page.goto(`${gateway.origin}/#/auth/login`);
      await page
        .getByPlaceholder('请输入用户名', { exact: true })
        .fill('system_admin');
      await page.getByPlaceholder('密码', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'login', exact: true }).click();
      await expect(page).toHaveURL(/\/home/);
      await page.goto(`${gateway.origin}/#/maintenance/monitor`);
      await page.getByRole('combobox').nth(0).press('ArrowDown');
      await page
        .locator('.ant-select-dropdown:visible')
        .getByText(configuration.name, { exact: true })
        .click();
      await page.getByRole('combobox').nth(1).press('ArrowDown');
      await page
        .locator('.ant-select-dropdown:visible')
        .getByText(device.deviceName, { exact: true })
        .click();
      const row = (key: string) =>
        page
          .locator('tr')
          .filter({ has: page.getByText(key, { exact: true }) });
      await expect(row('modbus-scaled')).toContainText(
        String(order === 0 ? 20 : 5120),
      );
      await expect(row('modbus-scaled')).toContainText('未知');
      await page.screenshot({
        path: testInfo.outputPath('modbus-native-collection.png'),
        fullPage: true,
      });
      const authorityId = randomUUID();
      const authority = await api(
        request,
        gateway,
        token,
        'POST',
        '/control/authorities',
        { authorityId, label: 'Owned independent native libmodbus fixture' },
      );
      await api(
        request,
        gateway,
        token,
        'POST',
        `/control/authorities/${authorityId}/verify`,
        {
          expectedRevision: authority.revision,
          reason: 'Independent native memory fixture has no physical outputs',
          evidence: { port, library: '3.2.0' },
        },
      );
      const route = await api(
        request,
        gateway,
        token,
        'PUT',
        `/control/routes/${device.id}`,
        {
          authorityId,
          channelId: channel.id,
          expectedRevision: null,
          reason: 'Bind owned native Modbus memory',
          routeSnapshot: {
            host: 'localhost',
            port,
            unit: 1,
            byteOrder: order,
            wordOrder: order,
          },
        },
      );
      await api(
        request,
        gateway,
        token,
        'POST',
        `/control/routes/${device.id}/verify`,
        {
          expectedRevision: route.revision,
          reason: 'Verify the original native memory route',
          evidence: { port, order },
        },
      );
      const expectation = {
        expectedChannelId: channel.id,
        expectedDeviceId: device.id,
        expectedConfigurationRevision: active.configuration.appliedRevision,
        timeoutMs: 3000,
      };
      const terminal = async (receipt: { operation_id: string }) => {
        await expect
          .poll(async () => {
            const details = await api(
              request,
              gateway,
              token,
              'GET',
              `/control/operations/${receipt.operation_id}`,
            );
            return details.operation.state;
          })
          .toBe('serviceAccepted');
        return api(
          request,
          gateway,
          token,
          'GET',
          `/control/operations/${receipt.operation_id}`,
        );
      };
      const written = await api(
        request,
        gateway,
        token,
        'POST',
        '/point/write',
        {
          ...expectation,
          pointId: point.id,
          value: 9320,
          idempotencyKey: randomUUID(),
        },
      );
      const records = [await terminal(written)];
      await expect(row('modbus-scaled')).toContainText('9320');
      await expect(row('modbus-alias')).toContainText('4660');
      const actionResult = await api(
        request,
        gateway,
        token,
        'POST',
        `/action/${action.id}/debug`,
        {
          ...expectation,
          params: {
            coil: true,
            register: 22_136,
            coils: true,
            registers: 287_454_020,
          },
          idempotencyKey: randomUUID(),
        },
      );
      records.push(await terminal(actionResult));
      await expect(row('modbus-action-register')).toContainText('22136');
      await expect(row('modbus-multiple')).toContainText('287454020');
      await writeFile(
        testInfo.outputPath('modbus-governed-operations.json'),
        JSON.stringify(records, null, 2),
      );
      await page.goto(`${gateway.origin}/#/maintenance/action-debug`);
      await page.getByPlaceholder('操作 ID').fill(actionResult.operation_id);
      await page.getByRole('button', { name: '查询操作', exact: true }).click();
      await expect(
        page.locator('code').filter({ hasText: actionResult.operation_id }),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('modbus-native-action-history.png'),
        fullPage: true,
      });
      await api(request, gateway, token, 'PUT', '/channel/change-status', {
        id: channel.id,
        status: 1,
      });
      await expect
        .poll(async () => {
          const details = await api(
            request,
            gateway,
            token,
            'GET',
            `/channel/detail/${channel.id}`,
          );
          return details.connectionState?.phase;
        })
        .toBe('Disconnected');
      await expect
        .poll(() => rows().findLast((row) => row.active === 0)?.active)
        .toBe(0);
      const report = rows().findLast((row) => row.active === 0);
      expect(report?.writes).toBe(5);
      expect(
        rows()
          .filter((row) => [5, 6, 15, 16].includes(Number(row.function)))
          .map((row) => row.function),
      ).toEqual([6, 5, 6, 15, 16]);
      expect(errors).toEqual([]);
    } finally {
      await writeFile(
        testInfo.outputPath('modbus-independent-native-peer.log'),
        await peer.stop(),
      );
    }
  });
}

for (const interruption of ['crash', 'timeout'] as const) {
  test(`Modbus ${interruption} recovers one issued write on the same database`, async ({
    gateway,
    request,
  }) => {
    if (!peerPath) throw new Error('Missing native libmodbus peer');
    const peer = startNativePeer(peerPath);
    let relay:
      | Awaited<ReturnType<typeof withholdWriteAcknowledgement>>
      | undefined;
    try {
      relay = await withholdWriteAcknowledgement(await peer.ready());
      const { password, token } = await initializeAdmin(request, gateway);
      await installNativeArtifact(
        request,
        gateway,
        token,
        'driver',
        'ng_driver_modbus',
      );
      const [driver] = await api(
        request,
        gateway,
        token,
        'GET',
        '/driver/list',
      );
      const address = { host: '127.0.0.1', port: relay.port };
      await api(request, gateway, token, 'POST', '/channel', {
        name: 'modbus-write-recovery',
        driverId: driver.id,
        collectionType: 1,
        period: 200,
        reportType: 0,
        connectionPolicy: {
          connectTimeoutMs: 1000,
          readTimeoutMs: 1000,
          writeTimeoutMs: interruption === 'crash' ? 6000 : 500,
        },
        driverConfig: {
          connection: { kind: 'tcp', ...address },
          byteOrder: 0,
          wordOrder: 0,
        },
      });
      const [channel] = await api(
        request,
        gateway,
        token,
        'GET',
        '/channel/list',
      );
      await api(request, gateway, token, 'POST', '/device', {
        channelId: channel.id,
        deviceName: 'Independent register',
        deviceType: 'libmodbus-recovery',
        driverConfig: { slaveId: 1 },
      });
      const [device] = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/${channel.id}/sub-devices`,
      );
      await api(request, gateway, token, 'POST', '/point', {
        deviceId: device.id,
        name: 'Recovered register',
        key: 'recovered-register',
        type: 0,
        dataType: 4,
        accessMode: 2,
        minValue: null,
        maxValue: null,
        unit: null,
        transformDataType: null,
        transformScale: null,
        transformOffset: null,
        transformNegate: false,
        driverConfig: { functionCode: 3, address: 1, quantity: 1 },
      });
      const [point] = await api(request, gateway, token, 'GET', '/point/list');
      const channelDetail = () =>
        api(request, gateway, token, 'GET', `/channel/detail/${channel.id}`);
      await expect
        .poll(async () => {
          const current = await channelDetail();
          return current.connectionState?.phase;
        })
        .toBe('Connected');
      const detail = await channelDetail();
      expect(detail.configuration.state).toBe('active');
      expect(detail.configuration.desiredRevision).toBe(
        detail.configuration.appliedRevision,
      );
      const authorityId = randomUUID();
      const authority = await api(
        request,
        gateway,
        token,
        'POST',
        '/control/authorities',
        {
          authorityId,
          label: 'Independent libmodbus memory',
        },
      );
      await api(
        request,
        gateway,
        token,
        'POST',
        `/control/authorities/${authorityId}/verify`,
        {
          expectedRevision: authority.revision,
          reason: 'The independent peer owns this loopback memory',
          evidence: address,
        },
      );
      const route = await api(
        request,
        gateway,
        token,
        'PUT',
        `/control/routes/${device.id}`,
        {
          authorityId,
          channelId: channel.id,
          expectedRevision: null,
          reason: 'Bind the independent measurement route',
          routeSnapshot: { ...address, unitId: 1 },
        },
      );
      await api(
        request,
        gateway,
        token,
        'POST',
        `/control/routes/${device.id}/verify`,
        {
          expectedRevision: route.revision,
          reason: 'Confirm the physical unit and register',
          evidence: { unitId: 1, register: 1 },
        },
      );
      const intent = {
        expectedChannelId: channel.id,
        expectedDeviceId: device.id,
        expectedConfigurationRevision: detail.configuration.appliedRevision,
        pointId: point.id,
        value: 542,
        idempotencyKey: randomUUID(),
        timeoutMs: 8000,
      };
      const issued = await api(
        request,
        gateway,
        token,
        'POST',
        '/point/write',
        intent,
      );
      const operationPath = `/control/operations/${issued.operation_id}`;
      const operation = async (credential: string) => {
        const detail = await api(
          request,
          gateway,
          credential,
          'GET',
          operationPath,
        );
        return detail.operation;
      };
      await expect.poll(relay.withheld).toBe(1);
      const database = resolve(gateway.directory, 'data/ng-gateway.db');
      const original = await stat(database, { bigint: true });
      if (interruption === 'crash') {
        expect(await operation(token)).toMatchObject({
          state: 'dispatching',
          phase: 'parameterWrite',
        });
        await gateway.restartAfterCrash();
      } else {
        await expect
          .poll(() => operation(token))
          .toMatchObject({ state: 'indeterminate' });
        await gateway.restart();
      }
      const restored = await stat(database, { bigint: true });
      expect([restored.dev, restored.ino]).toEqual([
        original.dev,
        original.ino,
      ]);
      const recoveredToken = await loginAdmin(request, gateway, password);
      await expect
        .poll(() => operation(recoveredToken))
        .toMatchObject({ state: 'indeterminate' });
      const replay = await api(
        request,
        gateway,
        recoveredToken,
        'POST',
        '/point/write',
        intent,
      );
      expect(replay.operation_id).toBe(issued.operation_id);
      const readCount = () =>
        peer.rows().filter((row) => row.function === 3).length;
      const beforeReplayRead = readCount();
      await expect.poll(readCount).toBeGreaterThan(beforeReplayRead);
      expect(relay.withheld()).toBe(1);
      const writes = peer.rows().filter((row) => row.function === 6);
      expect(writes).toHaveLength(1);
      expect(writes).toMatchObject([
        { address: 1, quantityOrValue: 542, writes: 1 },
      ]);
      const pending = await api(
        request,
        gateway,
        recoveredToken,
        'GET',
        '/control/operations?audience=mine&unresolved_only=true',
      );
      expect(
        pending.items.map((row: { operation_id: string }) => row.operation_id),
      ).toEqual([issued.operation_id]);
    } finally {
      await relay?.stop();
      await peer.stop();
    }
  });
}
