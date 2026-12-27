import type { Buffer } from 'node:buffer';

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
import { startReference } from './reference-peer';

const peerBinary = process.env.NG_MC_REFERENCE_PEER;
test.skip(!peerBinary, 'Requires the pinned MC server and manual 1E fixture');

for (const [series, frame] of [
  ['a', '1e'],
  ['qL', '3e'],
  ['qL', '4e'],
  ['iQR', '4e'],
] as const) {
  test(`MC ${series}/${frame} native kernel keeps collection, point writes and Action on the real governed path`, async ({
    gateway,
    page,
    request,
  }, testInfo) => {
    test.setTimeout(120_000);
    if (!peerBinary) throw new Error('Missing independent MC peer');
    const listener = createServer();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string')
      throw new Error('No MC peer port');
    const port = address.port;
    listener.close();
    await once(listener, 'close');
    const peer = startReference(
      'mc',
      process.env.NG_MC_REFERENCE_PYTHON,
      peerBinary,
      ['--frame', frame, '--port', String(port)],
    );
    const closed = once(peer, 'close');
    let output = '';
    peer.stdout.on('data', (value: Buffer) => {
      output += value.toString();
    });
    // Only complete stdout records are events. The supervisor captures stderr independently.
    const messages = () =>
      output
        .split('\n')
        .slice(0, -1)
        .filter((line) => line.startsWith('EVENT '))
        .map((line) => JSON.parse(line.slice(6)));
    const recordedWrites = () =>
      messages().filter((row) => [0x14_01, 0x14_02].includes(row.command));
    let completed = false;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await expect
        .poll(() => output, { timeout: 15_000 })
        .toContain(`"port":${port}`);
      const { token, password } = await initializeAdmin(request, gateway);
      await installNativeArtifact(
        request,
        gateway,
        token,
        'driver',
        'ng_driver_mc',
      );
      const drivers = await api(request, gateway, token, 'GET', '/driver/list');
      const driver = drivers.find(
        (entry: { driverType: string }) => entry.driverType === 'mc',
      );
      expect(driver).toBeTruthy();
      await publishFixture(
        request,
        gateway,
        token,
        'POST',
        '/channel',
        channelCreateRequest({
          name: 'mc-kernel-native',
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
            host: '127.0.0.1',
            port,
            series,
            frame,
            connectionCount: 2,
            maxBytesPerFrame: 256,
            route: { network: 0, pc: 255, moduleIo: 1023, station: 0 },
          },
        }),
      );
      const channels = await api(
        request,
        gateway,
        token,
        'GET',
        '/channel/list',
      );
      const channel = channels.find(
        (entry: { name: string }) => entry.name === 'mc-kernel-native',
      );
      expect(channel).toBeTruthy();
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: 'Independent MC test station',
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
          key: 'mc-scaled-word',
          data_type: 4,
          access_mode: 2,
          transform_data_type: 10,
          transform_scale: 2,
          driver_config: { address: 'D100' },
        },
        {
          name: 'Native REAL',
          key: 'mc-real',
          data_type: 9,
          transform_data_type: 10,
          access_mode: 0,
          driver_config: { address: 'D110' },
        },
        {
          name: 'Native bit',
          key: 'mc-bit',
          data_type: 0,
          access_mode: 2,
          driver_config: { address: 'M100' },
        },
        {
          name: 'Fixed STRING',
          key: 'mc-string',
          data_type: 11,
          access_mode: 0,
          driver_config: { address: 'D130', stringLenBytes: 4 },
        },
        {
          name: 'Signed whole word',
          key: 'mc-int8',
          data_type: 1,
          access_mode: 0,
          driver_config: { address: 'D120' },
        },
        {
          name: 'Rejected address',
          key: 'mc-rejected-address',
          data_type: 4,
          access_mode: 2,
          driver_config: { address: 'D9999' },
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
          name: 'MC exact scaled Action',
          command: 'write-scaled-word',
          inputs: [
            {
              name: 'Operator word',
              key: 'word',
              dataType: 4,
              required: true,
              defaultValue: null,
              minValue: null,
              maxValue: null,
              transformDataType: 10,
              transformScale: 2,
              transformOffset: null,
              transformNegate: false,
              driverConfig: { address: 'D100' },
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
        (entry: { key: string }) => entry.key === 'mc-scaled-word',
      );
      const rejectedPoint = points.find(
        (entry: { key: string }) => entry.key === 'mc-rejected-address',
      );
      expect(
        rejectedPoint,
        'configured rejected MC address point',
      ).toBeTruthy();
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
        .getByText('mc-kernel-native', { exact: true })
        .click();
      await page.getByRole('combobox').nth(1).press('ArrowDown');
      await page
        .locator('.ant-select-dropdown:visible')
        .getByText(device.device_name, { exact: true })
        .click();
      const locales = JSON.parse(
        await readFile(
          resolve(
            import.meta.dirname,
            '../../src/locales/langs/zh-CN/page.json',
          ),
          'utf8',
        ),
      );
      const wordRow = page
        .locator('tr')
        .filter({ has: page.getByText('mc-scaled-word', { exact: true }) });
      await expect(
        wordRow.getByText(locales.monitor.realtime.freshness.current, {
          exact: true,
        }),
      ).toBeVisible();
      await expect(wordRow).toContainText('9320');
      await expect(
        page
          .locator('tr')
          .filter({ has: page.getByText('mc-string', { exact: true }) }),
      ).toContainText('abc');
      await expect(
        page
          .locator('tr')
          .filter({ has: page.getByText('mc-int8', { exact: true }) }),
      ).toContainText('-2');
      await page.screenshot({
        path: testInfo.outputPath('mc-native-collection.png'),
        fullPage: true,
      });
      const authorityId = randomUUID();
      const authority = await api(
        request,
        gateway,
        token,
        'POST',
        '/control/authorities',
        {
          authorityId,
          label: 'Isolated MC device memory',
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
          reason: 'Independent fixture has no physical outputs',
          evidence: {
            source:
              frame === '1e'
                ? 'SH-080008-AB and VirtualMelsecR memory'
                : 'VirtualMelsecR SLMP server',
            port,
          },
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
          reason: 'Bind the owned independent MC memory fixture',
          routeSnapshot: { host: '127.0.0.1', port, series, frame },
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
          reason: 'Isolated MC test route',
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
      await expect.poll(() => recordedWrites().length).toBe(3);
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
      expect(recordedWrites()).toHaveLength(3);
      await writeFile(
        testInfo.outputPath('mc-governed-operations.json'),
        JSON.stringify(records, null, 2),
      );
      await page.goto(`${gateway.origin}/#/maintenance/device-operations`);
      await page.getByPlaceholder('操作 ID').fill(action.operation_id);
      await page.getByRole('button', { name: '查询操作', exact: true }).click();
      await expect(
        page.locator('code').filter({ hasText: action.operation_id }),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('mc-action-history.png'),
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
      if (peer.exitCode === null && peer.signalCode === null)
        peer.kill('SIGTERM');
      await closed;
      expect(peer.exitCode).toBe(0);
      const final = output
        .split('\n')
        .find((line) => line.startsWith('FINAL '));
      if (completed) {
        const memory = JSON.parse(final?.slice(6) ?? '{}');
        expect(memory.d100).toBe(15);
        expect(memory.activeConnections).toBe(0);
        expect(output.endsWith('\n')).toBe(true);
        const requests = messages();
        expect(requests.length).toBeGreaterThan(0);
        expect(requests.every((row) => row.family === frame)).toBe(true);
        const writes = recordedWrites();
        expect(writes).toHaveLength(3);
        expect(writes.map((row) => row.status === 0)).toEqual([
          true,
          true,
          false,
        ]);
        if (frame !== '1e')
          expect(
            writes.every((row) => row.implementation === 'virtualmelsecr'),
          ).toBe(true);
      }
      await writeFile(testInfo.outputPath('mc-independent-peer.log'), output);
    }
  });
}
