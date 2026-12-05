import type { ControlHistoryPageView } from '../../src/api/generated/control-history-page-view';

import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import { api, initializeAdmin, installNativeArtifact, test } from './gateway';

test('real Modbus control evidence is discoverable and an unresolved operation stays visible', async ({
  gateway,
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const registers = new Uint16Array(16);
  const writes: { address: number; value: number }[] = [];
  const sockets = new Set<import('node:net').Socket>();
  let disconnectNextWrite = false;
  const peer = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    let pending = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 7) {
        const length = pending.readUInt16BE(4);
        if (pending.readUInt16BE(2) !== 0 || length < 2 || length > 253) {
          socket.destroy();
          return;
        }
        const frameLength = 6 + length;
        if (pending.length < frameLength) return;
        const frame = pending.subarray(0, frameLength);
        pending = pending.subarray(frameLength);
        const functionCode = frame[7];
        if (frame.length < 12 || functionCode === undefined) {
          socket.destroy();
          return;
        }
        const address = frame.readUInt16BE(8);
        const quantity = frame.readUInt16BE(10);
        let response: Buffer;
        if (
          functionCode === 3 &&
          quantity > 0 &&
          address + quantity <= registers.length
        ) {
          response = Buffer.alloc(2 + quantity * 2);
          response[0] = 3;
          response[1] = quantity * 2;
          for (let index = 0; index < quantity; index += 1) {
            response.writeUInt16BE(
              registers[address + index] ?? 0,
              2 + index * 2,
            );
          }
        } else if (functionCode === 6 && address < registers.length) {
          registers[address] = quantity;
          writes.push({ address, value: quantity });
          if (disconnectNextWrite) {
            disconnectNextWrite = false;
            socket.destroy();
            return;
          }
          response = frame.subarray(7, 12);
        } else {
          response = Buffer.from([functionCode | 0x80, 2]);
        }
        const reply = Buffer.alloc(7 + response.length);
        frame.copy(reply, 0, 0, 4);
        reply.writeUInt16BE(response.length + 1, 4);
        reply[6] = frame[6] ?? 1;
        response.copy(reply, 7);
        socket.write(reply);
      }
      if (pending.length > 1024) socket.destroy();
    });
  });
  peer.listen(0, '127.0.0.1');
  await once(peer, 'listening');
  const address = peer.address();
  if (!address || typeof address === 'string')
    throw new Error('No Modbus peer port');
  try {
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
      (candidate: { driverType: string }) => candidate.driverType === 'modbus',
    );
    expect(driver).toBeTruthy();

    expect(
      await api(
        request,
        gateway,
        token,
        'POST',
        '/channel',
        channelCreateRequest({
          name: 'history-loopback',
          driverId: driver.id,
          collectionType: 1,
          period: 500,
          reportType: 0,
          connectionPolicy: {
            connectTimeoutMs: 1000,
            readTimeoutMs: 1000,
            writeTimeoutMs: 1000,
          },
          driverConfig: {
            byteOrder: 0,
            wordOrder: 0,
            connection: { kind: 'tcp', host: '127.0.0.1', port: address.port },
          },
        }),
      ),
    ).toBe(true);
    const channels = await api(request, gateway, token, 'GET', '/channel/list');
    const channel = channels.find(
      (candidate: { name: string }) => candidate.name === 'history-loopback',
    );
    expect(channel).toBeTruthy();
    expect(
      await api(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: 'loopback-meter',
        device_type: 'isolated-peer',
        driver_config: { slaveId: 1 },
      }),
    ).toBe(true);
    const devices = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/${channel.id}/sub-devices`,
    );
    const device = devices.find(
      (candidate: { device_name: string }) =>
        candidate.device_name === 'loopback-meter',
    );
    expect(device).toBeTruthy();
    expect(
      await api(request, gateway, token, 'POST', '/point', {
        device_id: device.id,
        name: 'writable register',
        key: 'register0',
        type: 0,
        data_type: 4,
        access_mode: 2,
        unit: null,
        min_value: null,
        max_value: null,
        transform_data_type: null,
        transform_scale: null,
        transform_offset: null,
        transform_negate: false,
        driver_config: { address: 0, functionCode: 3, quantity: 1 },
      }),
    ).toBe(true);
    const points = await api(request, gateway, token, 'GET', '/point/list');
    const point = points.find(
      (candidate: { key: string }) => candidate.key === 'register0',
    );
    expect(point).toBeTruthy();
    await expect
      .poll(
        async () => {
          const current = await api(
            request,
            gateway,
            token,
            'GET',
            `/channel/detail/${channel.id}`,
          );
          return (
            current.configuration?.state === 'active' &&
            current.configuration?.applied_revision ===
              current.configuration?.desired_revision
          );
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    const active = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/detail/${channel.id}`,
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
        label: 'isolated Modbus register peer',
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
        reason: 'Local protocol peer and address were independently inspected',
        evidence: { host: '127.0.0.1', port: address.port, unitId: 1 },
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
        reason: 'Bind the configured channel to the verified local peer',
        routeSnapshot: { host: '127.0.0.1', port: address.port, unitId: 1 },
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
        reason: 'Device unit ID and writable register confirmed',
        evidence: { unitId: 1, register: 0 },
      },
    );

    const write = (value: number) =>
      api(request, gateway, token, 'POST', '/point/write', {
        expectedChannelId: channel.id,
        expectedDeviceId: device.id,
        expectedConfigurationRevision: active.configuration.applied_revision,
        pointId: point.id,
        value,
        idempotencyKey: randomUUID(),
        timeoutMs: 2000,
      });
    const accepted = await write(123);
    await expect
      .poll(
        async () => {
          const details = await api(
            request,
            gateway,
            token,
            'GET',
            `/control/operations/${accepted.operation_id}`,
          );
          return details.operation.state;
        },
        { timeout: 10_000 },
      )
      .toBe('serviceAccepted');
    expect(writes).toEqual([{ address: 0, value: 123 }]);
    const lookup = new URL('/api/control/operations/by-key', gateway.origin);
    const auth = {
      Authorization: `Bearer ${token}`,
      'X-Gateway-Contract': 'boot',
    };
    lookup.searchParams.set('idempotencyKey', accepted.idempotency_key);
    const retiredLookup = await request.get(lookup.href, { headers: auth });
    expect(retiredLookup.status()).toBe(400);
    lookup.search = '';
    lookup.searchParams.set('idempotency_key', accepted.idempotency_key);
    const lookupResponse = await request.get(lookup.href, { headers: auth });
    expect(lookupResponse.status()).toBe(200);
    const lookupBody = await lookupResponse.json();
    expect(lookupBody.data.operation.operation_id).toBe(accepted.operation_id);

    disconnectNextWrite = true;
    const uncertain = await write(234);
    const unresolvedPath = `/control/operations/${uncertain.operation_id}`;
    await expect
      .poll(
        async () => {
          const details = await api(
            request,
            gateway,
            token,
            'GET',
            unresolvedPath,
          );
          return details.operation.state;
        },
        { timeout: 10_000 },
      )
      .toBe('indeterminate');
    const original = await api(request, gateway, token, 'GET', unresolvedPath);
    const retired = await request.post(
      `${gateway.origin}/api${unresolvedPath}/reconcile`,
      {
        headers: auth,
        data: {
          expectedFingerprint: original.operation.fingerprint,
          reason: 'Legacy field must be rejected',
          evidence: { source: 'Modbus peer' },
        },
      },
    );
    expect(retired.status()).toBe(400);
    expect(await retired.json()).toMatchObject({ error: 'JsonMalformed' });
    const retiredCancel = await request.post(
      `${gateway.origin}/api${unresolvedPath}/cancel`,
      {
        headers: auth,
        data: {
          expectedFingerprint: original.operation.fingerprint,
          idempotencyKey: randomUUID(),
          reason: 'Legacy cancellation fields must be rejected',
        },
      },
    );
    expect(retiredCancel.status()).toBe(400);
    expect(await retiredCancel.json()).toMatchObject({
      error: 'JsonMalformed',
    });
    const afterRetired = await api(
      request,
      gateway,
      token,
      'GET',
      unresolvedPath,
    );
    expect(afterRetired.events).toEqual(original.events);
    expect(writes).toEqual([
      { address: 0, value: 123 },
      { address: 0, value: 234 },
    ]);
    const pending: ControlHistoryPageView = await api(
      request,
      gateway,
      token,
      'GET',
      '/control/operations?audience=mine&unresolved_only=true',
    );
    expect(pending.items.map((item) => item.operation_id)).toEqual([
      uncertain.operation_id,
    ]);
    const history: ControlHistoryPageView = await api(
      request,
      gateway,
      token,
      'GET',
      '/control/operations?audience=mine&limit=1',
    );
    expect(history.items.at(0)?.operation_id).toBe(uncertain.operation_id);
    const cursor = history.next_cursor;
    if (!cursor) throw new Error('The first history page has no continuation');
    const older: ControlHistoryPageView = await api(
      request,
      gateway,
      token,
      'GET',
      `/control/operations?audience=mine&limit=1&cursor=${encodeURIComponent(cursor)}`,
    );
    expect(older.items.at(0)?.operation_id).toBe(accepted.operation_id);
    expect(older.next_cursor).toBeNull();

    await page.goto(`${gateway.origin}/#/auth/login`);
    await page
      .getByPlaceholder('请输入用户名', { exact: true })
      .fill('system_admin');
    await page.getByPlaceholder('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'login', exact: true }).click();
    await expect(page).toHaveURL(/\/home/);
    await page.goto(`${gateway.origin}/#/maintenance/action-debug`);
    const historyCard = page
      .locator('.ant-card')
      .filter({ hasText: '操作历史与未决记录' });
    await expect(historyCard.getByText(uncertain.operation_id)).toBeVisible();
    await historyCard
      .getByRole('button', { name: uncertain.operation_id })
      .click();
    await expect(
      page.getByText('结果未知。请核实现场', { exact: false }),
    ).toBeVisible();
    expect(registers[0]).toBe(234);
    await page
      .getByRole('checkbox', { name: /我已核实这里显示的原操作目标/ })
      .check();
    await page
      .getByPlaceholder('核实原因')
      .fill('Isolated peer write log reviewed');
    await page
      .getByPlaceholder('现场核实依据、结果和参考记录')
      .fill(
        'Test peer recorded register 0 = 234 once; the Modbus response was deliberately withheld.',
      );
    await page.getByRole('button', { name: '记录核实并解除占用' }).click();
    await expect
      .poll(async () => {
        const current = await api(
          request,
          gateway,
          token,
          'GET',
          `/control/operations/${uncertain.operation_id}`,
        );
        return current.operation.state;
      })
      .toBe('resolvedByOperator');
    const details = await api(
      request,
      gateway,
      token,
      'GET',
      `/control/operations/${uncertain.operation_id}`,
    );
    expect(
      details.events.some(
        (event: { state: string }) => event.state === 'indeterminate',
      ),
    ).toBe(true);
    await historyCard.getByRole('button', { name: '查询历史' }).click();
    await expect(
      historyCard.getByText('当前筛选条件下没有操作记录。'),
    ).toBeVisible();
    await historyCard.locator('.ant-select').nth(1).click();
    await page
      .locator('.ant-select-dropdown:visible')
      .getByText('全部状态', { exact: true })
      .click();
    await historyCard.getByRole('button', { name: '查询历史' }).click();
    await expect(historyCard.getByText(uncertain.operation_id)).toBeVisible();
    await expect(historyCard.getByText(accepted.operation_id)).toBeVisible();
    await historyCard
      .getByRole('button', { name: accepted.operation_id })
      .click();
    await expect(
      page.locator('code').filter({ hasText: accepted.operation_id }),
    ).toBeVisible();
  } finally {
    const closed = once(peer, 'close');
    for (const socket of sockets) socket.destroy();
    peer.close();
    await closed;
  }
});
