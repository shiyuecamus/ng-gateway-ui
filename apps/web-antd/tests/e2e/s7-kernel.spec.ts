import type { Buffer } from 'node:buffer';

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import process from 'node:process';

import { expect } from '@playwright/test';

import { actionCreateRequest } from '../../src/api/core/action-configuration';
import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  publishFixture,
  test,
} from './gateway';

const peerBinary = process.env.NG_S7_REFERENCE_PEER;
test.skip(!peerBinary, 'Requires the independently source-pinned Snap7 peer');

test('S7 native kernel keeps collection, point writes and Action on the real governed path', async ({
  gateway,
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  if (!peerBinary) throw new Error('Missing independent S7 peer');
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string')
    throw new Error('No S7 peer port');
  const port = address.port;
  listener.close();
  await once(listener, 'close');
  const peer = spawn(peerBinary, [String(port)], {
    // Snap7 treats EOF on the supervisor pipe as a shutdown request.
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const peerClosed = new Promise<null | number>((resolve) => {
    peer.once('close', resolve);
  });
  let output = '';
  peer.on('error', (error) => {
    output += `${error.message}\n`;
  });
  peer.stdout.on('data', (value: Buffer) => {
    output += value.toString();
  });
  peer.stderr.on('data', (value: Buffer) => {
    output += value.toString();
  });
  let completed = false;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await expect
      .poll(() => output, { timeout: 15_000 })
      .toContain(`READY ${port}`);
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_s7',
    );
    const drivers = await api(request, gateway, token, 'GET', '/driver/list');
    const driver = drivers.find(
      (entry: { driverType: string }) => entry.driverType === 's7',
    );
    expect(driver).toBeTruthy();
    await publishFixture(
      request,
      gateway,
      token,
      'POST',
      '/channel',
      channelCreateRequest({
        name: 's7-kernel-native',
        driverId: driver.id,
        status: 1,
        collectionType: 1,
        period: 500,
        reportType: 0,
        connectionPolicy: {
          connectTimeoutMs: 3000,
          readTimeoutMs: 3000,
          writeTimeoutMs: 1000,
        },
        driverConfig: {
          cpu: 5,
          host: '127.0.0.1',
          port,
          tsap: { kind: 'rackSlot', rack: 0, slot: 1 },
          preferredPduSize: 240,
          preferredAmqCaller: 2,
          preferredAmqCallee: 80,
        },
      }),
    );
    const channels = await api(request, gateway, token, 'GET', '/channel/list');
    const channel = channels.find(
      (entry: { name: string }) => entry.name === 's7-kernel-native',
    );
    expect(channel).toBeTruthy();
    await publishFixture(request, gateway, token, 'POST', '/device', {
      channel_id: channel.id,
      device_name: 'Independent Snap7 PLC',
      device_type: 'independent-peer',
      driver_config: {},
    });
    const devices = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/${channel.id}/sub-devices`,
    );
    expect(devices).toHaveLength(1);
    const device = devices[0];
    const base = {
      device_id: device.id,
      type: 1,
      unit: null,
      min_value: null,
      max_value: null,
      transform_data_type: null,
      transform_scale: null,
      transform_offset: null,
      transform_negate: false,
    };
    for (const point of [
      {
        name: 'Scaled word',
        key: 's7-scaled-word',
        data_type: 10,
        access_mode: 2,
        transform_scale: 2,
        driver_config: { address: 'DB1.DBW0' },
      },
      {
        name: 'Native REAL',
        key: 's7-real',
        data_type: 10,
        access_mode: 0,
        driver_config: { address: 'DB1.REAL4' },
      },
      {
        name: 'Native bit',
        key: 's7-bit',
        data_type: 0,
        access_mode: 2,
        driver_config: { address: 'DB1.DBX8.3' },
      },
      {
        name: 'Split STRING',
        key: 's7-string',
        data_type: 11,
        access_mode: 0,
        driver_config: { address: 'DB1.STRING64' },
      },
      {
        name: 'Split WSTRING',
        key: 's7-wstring',
        data_type: 11,
        access_mode: 0,
        driver_config: { address: 'DB1.WSTRING512' },
      },
      {
        name: 'Unavailable DB',
        key: 's7-rejected-db',
        data_type: 10,
        access_mode: 2,
        driver_config: { address: 'DB99.DBW0' },
      },
    ])
      await publishFixture(request, gateway, token, 'POST', '/point', {
        ...base,
        ...point,
      });
    await publishFixture(
      request,
      gateway,
      token,
      'POST',
      '/action',
      actionCreateRequest({
        target: { kind: 'parameters' },
        deviceId: device.id,
        name: 'S7 exact scaled Action',
        command: 'write-scaled-word',
        inputs: [
          {
            name: 'Operator word',
            key: 'word',
            dataType: 10,
            required: true,
            defaultValue: null,
            minValue: null,
            maxValue: null,
            transformDataType: null,
            transformScale: 2,
            transformOffset: null,
            transformNegate: false,
            driverConfig: { address: 'DB1.DBW0' },
          },
        ],
      }),
    );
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
            current.configuration.applied_revision ===
              current.configuration.desired_revision &&
            current.connection_state?.phase === 'Connected'
          );
        },
        { timeout: 20_000 },
      )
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
      (entry: { key: string }) => entry.key === 's7-scaled-word',
    );
    const rejectedPoint = points.find(
      (entry: { key: string }) => entry.key === 's7-rejected-db',
    );
    const actions = await api(
      request,
      gateway,
      token,
      'GET',
      `/action/by-device/${device.id}`,
    );
    expect(actions).toHaveLength(1);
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
      .getByText('s7-kernel-native', { exact: true })
      .click();
    await page.getByRole('combobox').nth(1).press('ArrowDown');
    await page
      .locator('.ant-select-dropdown:visible')
      .getByText(device.device_name, { exact: true })
      .click();
    const locales = JSON.parse(
      await readFile(
        resolve(import.meta.dirname, '../../src/locales/langs/zh-CN/page.json'),
        'utf8',
      ),
    );
    const wordRow = page
      .locator('tr')
      .filter({ has: page.getByText('s7-scaled-word', { exact: true }) });
    await expect(
      wordRow.getByText(locales.monitor.realtime.freshness.current, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(wordRow).toContainText('9320');
    await expect(
      page
        .locator('tr')
        .filter({ has: page.getByText('s7-string', { exact: true }) }),
    ).toContainText('abc');
    await expect(
      page
        .locator('tr')
        .filter({ has: page.getByText('s7-wstring', { exact: true }) }),
    ).toContainText('😀');
    await page.screenshot({
      path: testInfo.outputPath('s7-native-collection.png'),
      fullPage: true,
    });
    const authorityId = randomUUID();
    const authority = await api(
      request,
      gateway,
      token,
      'POST',
      '/control/authorities',
      { authorityId, label: 'Owned independent Snap7 memory fixture' },
    );
    await api(
      request,
      gateway,
      token,
      'POST',
      `/control/authorities/${authorityId}/verify`,
      {
        expectedRevision: authority.revision,
        reason: 'Independent fixture has no physical outputs',
        evidence: { source: 'SHA-pinned Snap7 reference', port },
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
        reason: 'Bind the owned independent S7 memory fixture',
        routeSnapshot: { host: '127.0.0.1', port, tsap: 0x03_01 },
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
        reason: 'Owned local Snap7 fixture route',
        evidence: { port },
      },
    );
    const expectation = {
      expected_channel_id: channel.id,
      expected_device_id: device.id,
      expected_configuration_revision: active.configuration.applied_revision,
      timeout_ms: 3000,
    };
    const pointIntent = {
      operation: 'point_write',
      ...expectation,
      target_id: point.id,
      input: 20,
      idempotency_key: randomUUID(),
    };
    const writeResponse = await request.post(
      `${gateway.origin}/api/control/operations`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: pointIntent,
      },
    );
    const writeBody = await writeResponse.text();
    expect(writeResponse.status(), writeBody).toBe(200);
    const written = JSON.parse(writeBody).data;
    await expect
      .poll(async () => {
        const details = await api(
          request,
          gateway,
          token,
          'GET',
          `/control/operations/${written.operation_id}`,
        );
        return details.operation.state;
      })
      .toBe('serviceAccepted');
    await expect(wordRow).toContainText('20');

    const action = await api(
      request,
      gateway,
      token,
      'POST',
      '/control/operations',
      {
        operation: 'action',
        target_id: actions[0].id,
        ...expectation,
        input: { word: 30 },
        idempotency_key: randomUUID(),
      },
    );
    const rejected = await api(
      request,
      gateway,
      token,
      'POST',
      '/control/operations',
      {
        operation: 'point_write',
        ...expectation,
        target_id: rejectedPoint.id,
        input: 1,
        idempotency_key: randomUUID(),
      },
    );
    const records = [];
    for (const [receipt, state] of [
      [written, 'serviceAccepted'],
      [action, 'serviceAccepted'],
      [rejected, 'protocolRejected'],
    ] as const) {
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
        .toBe(state);
      records.push(
        await api(
          request,
          gateway,
          token,
          'GET',
          `/control/operations/${receipt.operation_id}`,
        ),
      );
    }
    const duplicate = await api(
      request,
      gateway,
      token,
      'POST',
      '/control/operations',
      pointIntent,
    );
    expect(duplicate.operation_id).toBe(written.operation_id);
    await expect(wordRow).toContainText('30');
    const writesBefore = output.split('EVENT 262144 ').length;
    const fractional = await request.post(
      `${gateway.origin}/api/control/operations`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: {
          operation: 'point_write',
          ...expectation,
          target_id: point.id,
          input: 14.5,
          idempotency_key: randomUUID(),
        },
      },
    );
    expect(fractional.status(), await fractional.text()).toBe(422);
    expect(output.split('EVENT 262144 ').length).toBe(writesBefore);
    await writeFile(
      testInfo.outputPath('s7-governed-operations.json'),
      JSON.stringify(records, null, 2),
    );
    await page.goto(`${gateway.origin}/#/maintenance/device-operations`);
    await page.getByPlaceholder('操作 ID').fill(action.operation_id);
    await page.getByRole('button', { name: '查询操作', exact: true }).click();
    await expect(
      page.locator('code').filter({ hasText: action.operation_id }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath('s7-action-history.png'),
      fullPage: true,
    });
    expect(errors).toEqual([]);
    await publishFixture(
      request,
      gateway,
      token,
      'PUT',
      '/channel/change-status',
      {
        id: channel.id,
        status: 1,
      },
    );
    await expect
      .poll(async () => {
        const detail = await api(
          request,
          gateway,
          token,
          'GET',
          `/channel/detail/${channel.id}`,
        );
        return detail.connection_state?.phase;
      })
      .toBe('Disconnected');
    completed = true;
  } finally {
    if (peer.exitCode === null && peer.signalCode === null) peer.stdin.end();
    expect(await peerClosed).toBe(0);
    const final = output.split('\n').find((line) => line.startsWith('FINAL '));
    if (completed) expect(final?.slice(6, 10)).toBe('000f');
    await writeFile(testInfo.outputPath('s7-independent-peer.log'), output);
  }
});
