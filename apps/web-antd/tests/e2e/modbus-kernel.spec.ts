import type { DeviceUpdateRequest } from '../../src/api/generated/device-update-request';
import type { PointUpdateRequest } from '../../src/api/generated/point-update-request';

import { createHash, randomUUID } from 'node:crypto';
import {
  appendFileSync,
  cpSync,
  lstatSync,
  readdirSync,
  readFileSync,
  renameSync,
} from 'node:fs';
import { stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import { actionCreateRequest } from '../../src/api/core/action-configuration';
import {
  channelCreateRequest,
  channelUpdateRequest,
} from '../../src/api/core/channel-update';
import {
  api,
  currentProposal,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  newChannelProposal,
  publishFixture,
  seedPublishedSources,
  test,
} from './gateway';
import { startNativePeer, withholdWriteAcknowledgement } from './modbus-peer';

const peerPath = process.env.NG_MODBUS_REFERENCE_PEER;
test.skip(
  !peerPath,
  'Requires the digest-qualified independent native libmodbus peer',
);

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
      const modelUsage = async () => {
        const status = await api(
          request,
          gateway,
          token,
          'GET',
          '/system/lifecycle',
        );
        const bytes = BigInt(status.driver_model_bytes_used);
        expect(bytes).toBeLessThanOrEqual(
          BigInt(status.driver_model_bytes_limit),
        );
        expect(bytes).toBeLessThanOrEqual(BigInt(status.managed_bytes_used));
        return bytes.toString();
      };
      const baselineModels = await modelUsage();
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
      const retired = await request.post(newChannelProposal(gateway), {
        headers,
        data: channelCreateRequest({
          ...configuration,
          driverConfig: { ...configuration.driverConfig, tcpPoolSize: 2 },
        }),
      });
      expect(retired.status(), await retired.text()).toBe(422);
      await publishFixture(
        request,
        gateway,
        token,
        'POST',
        '/channel',
        channelCreateRequest(configuration),
      );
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
      const channelUpdate = channelUpdateRequest(channel.id, {
        retainedDriverFields: [],
        ...configuration,
        period: 550,
      });
      const oldChannelField = await request.put(
        await currentProposal(request, gateway, token, 'channel', channel.id),
        {
          headers,
          data: { ...channelUpdate, driverId: configuration.driverId },
        },
      );
      expect(oldChannelField.status(), await oldChannelField.text()).toBe(400);
      expect(
        await publishFixture(
          request,
          gateway,
          token,
          'PUT',
          '/channel',
          channelUpdate,
        ),
      ).toHaveProperty('change_id');
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: 'Independent native Modbus memory',
        device_type: 'libmodbus-oracle',
        driver_config: { slaveId: 1 },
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
        device_name: device.device_name,
        device_type: device.device_type,
      };
      const devicePath = `/device/detail/${device.id}`;
      const beforeDevice = await api(
        request,
        gateway,
        token,
        'GET',
        devicePath,
      );
      const noOp = await request.put(
        await currentProposal(request, gateway, token, 'device', channel.id),
        { headers, data: deviceUpdate },
      );
      expect(noOp.status(), await noOp.text()).toBe(409);
      expect(await noOp.json()).toMatchObject({
        error: 'ConfigurationUnchanged',
      });
      await publishFixture(request, gateway, token, 'PUT', '/device', {
        ...deviceUpdate,
        device_type: 'libmodbus-intermediate',
      });
      const interim = await api(request, gateway, token, 'GET', devicePath);
      expect(interim).toEqual({
        ...beforeDevice,
        device_type: 'libmodbus-intermediate',
      });
      expect(
        await publishFixture(
          request,
          gateway,
          token,
          'PUT',
          '/device',
          deviceUpdate,
        ),
      ).toHaveProperty('change_id');
      const invalidDevice = await request.put(
        await currentProposal(request, gateway, token, 'device', channel.id),
        {
          headers,
          data: { ...deviceUpdate, driver_config: null },
        },
      );
      expect(invalidDevice.status(), await invalidDevice.text()).toBe(422);
      const oldDeviceField = await request.put(
        await currentProposal(request, gateway, token, 'device', channel.id),
        {
          headers,
          data: { ...deviceUpdate, status: 1 },
        },
      );
      expect(oldDeviceField.status(), await oldDeviceField.text()).toBe(400);
      expect(await api(request, gateway, token, 'GET', devicePath)).toEqual(
        beforeDevice,
      );
      const base = {
        device_id: device.id,
        type: 1,
        min_value: null,
        max_value: null,
        unit: null,
        transform_data_type: null,
        transform_scale: null,
        transform_offset: null,
        transform_negate: false,
        access_mode: 0,
      };
      for (const point of [
        {
          name: 'Scaled original register',
          key: 'modbus-scaled',
          data_type: 4,
          transform_data_type: 10,
          transform_scale: 2,
          access_mode: 2,
          driver_config: { functionCode: 3, address: 10, quantity: 1 },
        },
        {
          name: 'Same register alias',
          key: 'modbus-alias',
          data_type: 4,
          driver_config: { functionCode: 3, address: 10, quantity: 1 },
        },
        {
          name: 'Native action register',
          key: 'modbus-action-register',
          data_type: 4,
          driver_config: { functionCode: 3, address: 13, quantity: 1 },
        },
        {
          name: 'Native multiple registers',
          key: 'modbus-multiple',
          data_type: 6,
          driver_config: { functionCode: 3, address: 20, quantity: 2 },
        },
        {
          name: 'Native single coil',
          key: 'modbus-coil',
          data_type: 0,
          driver_config: { functionCode: 1, address: 10, quantity: 1 },
        },
        {
          name: 'Native coil range readback',
          key: 'modbus-coils',
          data_type: 0,
          driver_config: { functionCode: 1, address: 30, quantity: 1 },
        },
      ])
        await publishFixture(request, gateway, token, 'POST', '/point', {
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
        data_type: alias.data_type,
        access_mode: alias.access_mode,
        transform_negate: false,
        driver_config: alias.driver_config,
      };
      for (const [change, currentUnit] of [
        [{ ...pointUpdate, unit: 'C' }, 'C'],
        [
          { ...pointUpdate, name: 'Same register alias with retained unit' },
          'C',
        ],
        [{ ...pointUpdate, unit: null }, null],
      ] as const) {
        expect(
          await publishFixture(
            request,
            gateway,
            token,
            'PUT',
            '/point',
            change,
          ),
        ).toHaveProperty('change_id');
        const updated = await api(request, gateway, token, 'GET', pointPath);
        expect(updated.unit).toBe(currentUnit);
      }
      const invalid = await request.post(
        await currentProposal(request, gateway, token, 'point', channel.id),
        {
          headers,
          data: {
            ...base,
            name: 'Invalid scalar width',
            key: 'invalid',
            data_type: 9,
            driver_config: { functionCode: 3, address: 65_535, quantity: 3 },
          },
        },
      );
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
      await publishFixture(
        request,
        gateway,
        token,
        'POST',
        '/action',
        actionCreateRequest({
          target: { kind: 'parameters' },
          deviceId: device.id,
          name: 'Original native write services',
          command: 'native-writes',
          inputs,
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
            detail.configuration.applied_revision ===
              detail.configuration.desired_revision &&
            detail.connection_state?.phase === 'Connected'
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
        .getByText(device.device_name, { exact: true })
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
        expected_channel_id: channel.id,
        expected_device_id: device.id,
        expected_configuration_revision: active.configuration.applied_revision,
        timeout_ms: 3000,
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
        '/control/operations',
        {
          operation: 'point_write',
          ...expectation,
          target_id: point.id,
          input: 9320,
          idempotency_key: randomUUID(),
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
        '/control/operations',
        {
          operation: 'action',
          target_id: action.id,
          ...expectation,
          input: {
            coil: true,
            register: 22_136,
            coils: true,
            registers: 287_454_020,
          },
          idempotency_key: randomUUID(),
        },
      );
      records.push(await terminal(actionResult));
      await expect(row('modbus-action-register')).toContainText('22136');
      await expect(row('modbus-multiple')).toContainText('287454020');
      await writeFile(
        testInfo.outputPath('modbus-governed-operations.json'),
        JSON.stringify(records, null, 2),
      );
      await page.goto(`${gateway.origin}/#/maintenance/device-operations`);
      await page.getByPlaceholder('操作 ID').fill(actionResult.operation_id);
      await page.getByRole('button', { name: '查询操作', exact: true }).click();
      await expect(
        page.locator('code').filter({ hasText: actionResult.operation_id }),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('modbus-native-action-history.png'),
        fullPage: true,
      });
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
          const details = await api(
            request,
            gateway,
            token,
            'GET',
            `/channel/detail/${channel.id}`,
          );
          return details.connection_state?.phase;
        })
        .toBe('Disconnected');
      await expect
        .poll(() => rows().findLast((row) => row.active === 0)?.active)
        .toBe(0);
      // A disabled channel still owns the installed model. Only removal
      // retires it, and the process must recover the entire original delta.
      const stoppedModels = await modelUsage();
      expect(BigInt(stoppedModels)).toBeGreaterThan(BigInt(baselineModels));
      const modelCycles: string[] = [];
      for (let round = 0; round < 2; round++) {
        await publishFixture(
          request,
          gateway,
          token,
          'PUT',
          '/channel/change-status',
          { id: channel.id, status: 0 },
        );
        const reads = () => rows().filter((row) => row.function === 3).length;
        const previous = reads();
        await expect.poll(reads).toBeGreaterThan(previous);
        const charged = await modelUsage();
        expect(BigInt(charged)).toBeGreaterThan(BigInt(baselineModels));
        modelCycles.push(charged);
        await publishFixture(
          request,
          gateway,
          token,
          'PUT',
          '/channel/change-status',
          { id: channel.id, status: 1 },
        );
        await expect.poll(modelUsage).toBe(stoppedModels);
      }
      expect(modelCycles[0]).toEqual(modelCycles[1]);
      const final = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/detail/${channel.id}`,
      );
      await publishFixture(
        request,
        gateway,
        token,
        'DELETE',
        `/channel/${channel.id}`,
        undefined,
        `${channel.id}@${final.configuration.desired_revision}`,
      );
      expect(
        await api(request, gateway, token, 'GET', '/channel/list'),
      ).toEqual([]);
      await expect.poll(modelUsage).toBe(baselineModels);
      const released = await modelUsage();
      console.log(
        'commissioning-model-cycles',
        JSON.stringify({
          order,
          baselineModels,
          stoppedModels,
          modelCycles,
          released,
        }),
      );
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

/** Restore only this test's stopped private installation. A complete data tree
 * includes original assets and identity, plus persistent queues and WAL files. */
function restoreStoppedData(root: string) {
  const live = resolve(root, 'data');
  const snapshot = resolve(root, 'snapshot');
  const previous = resolve(root, 'original');
  const inventory = (base: string) => {
    const rows = new Map<string, string>();
    const pending = [''];
    while (pending.length > 0) {
      const prefix = pending.pop();
      if (prefix === undefined) throw new Error('Missing installation folder');
      for (const name of readdirSync(resolve(base, prefix))) {
        const path = prefix ? `${prefix}/${name}` : name;
        const file = resolve(base, path);
        const meta = lstatSync(file);
        if (meta.isDirectory()) {
          pending.push(path);
          continue;
        }
        if (!meta.isFile()) throw new Error('Unexpected snapshot member');
        rows.set(
          path,
          `${(meta.mode & 0o777).toString(8)}/${createHash('sha256')
            .update(readFileSync(file))
            .digest('hex')}`,
        );
      }
    }
    return rows;
  };
  const original = inventory(live);
  expect(original.has('ng-gateway.db')).toBe(true);
  expect(
    [...original.keys()].some((p) => p.startsWith('ng-gateway.db.identity/')),
  ).toBe(true);
  cpSync(live, snapshot, {
    recursive: true,
    errorOnExist: true,
    force: false,
    preserveTimestamps: true,
  });
  expect(inventory(snapshot)).toEqual(original);
  renameSync(live, previous);
  try {
    cpSync(snapshot, live, {
      recursive: true,
      errorOnExist: true,
      force: false,
      preserveTimestamps: true,
    });
    expect(inventory(live)).toEqual(original);
    const db = new DatabaseSync(resolve(live, 'ng-gateway.db'), {
      readOnly: true,
    });
    try {
      expect(db.prepare('PRAGMA integrity_check').all()).toEqual([
        { integrity_check: 'ok' },
      ]);
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      expect(
        db
          .prepare(
            "SELECT count(*) n FROM control_operation WHERE state='indeterminate'",
          )
          .get(),
      ).toEqual({ n: 1 });
      expect(
        db.prepare('SELECT count(*) n FROM control_operation_occupancy').get()
          ?.n,
      ).toBeGreaterThan(0);
    } finally {
      db.close();
    }
  } catch (error) {
    if (readdirSync(root).includes('data'))
      renameSync(live, resolve(root, 'refused-copy'));
    renameSync(previous, live);
    throw error;
  }
}

for (const interruption of [
  'crash',
  'timeout',
  'pressure',
  'gateway-single',
  'gateway-batch',
] as const) {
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
      const exception =
        interruption === 'gateway-single' || interruption === 'gateway-batch';
      const batch = interruption === 'gateway-batch';
      relay = await withholdWriteAcknowledgement(
        await peer.ready(),
        exception
          ? { address: 1, value: 542, downstreamTimeout: true }
          : 'hold',
      );
      if (interruption === 'pressure') {
        test.setTimeout(120_000);
        await gateway.restart(undefined, () =>
          appendFileSync(
            resolve(gateway.directory, 'gateway.toml'),
            '\n[general.commissioning]\nmax_source_bytes=65536\nmax_drafts=2\n',
          ),
        );
      }
      if (interruption === 'timeout')
        await seedPublishedSources(gateway, 0, 50_000);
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
      await publishFixture(
        request,
        gateway,
        token,
        'POST',
        '/channel',
        channelCreateRequest({
          name: 'modbus-write-recovery',
          driverId: driver.id,
          collectionType: 1,
          period: 200,
          reportType: 0,
          connectionPolicy: {
            connectTimeoutMs: 1000,
            readTimeoutMs: 1000,
            writeTimeoutMs: interruption === 'timeout' ? 500 : 6000,
          },
          driverConfig: {
            connection: { kind: 'tcp', ...address },
            byteOrder: 0,
            wordOrder: 0,
          },
        }),
      );
      const [channel] = await api(
        request,
        gateway,
        token,
        'GET',
        '/channel/list',
      );
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: 'Independent register',
        device_type: 'libmodbus-recovery',
        driver_config: { slaveId: 1 },
      });
      const [device] = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/${channel.id}/sub-devices`,
      );
      await publishFixture(request, gateway, token, 'POST', '/point', {
        device_id: device.id,
        name: 'Recovered register',
        key: 'recovered-register',
        type: 0,
        data_type: 4,
        access_mode: 2,
        min_value: null,
        max_value: null,
        unit: null,
        transform_data_type: null,
        transform_scale: null,
        transform_offset: null,
        transform_negate: false,
        driver_config: { functionCode: 3, address: 1, quantity: 1 },
      });
      if (exception) {
        await publishFixture(request, gateway, token, 'POST', '/point', {
          device_id: device.id,
          name: 'Unrelated register',
          key: 'free-register',
          type: 0,
          data_type: 4,
          access_mode: 2,
          min_value: null,
          max_value: null,
          unit: null,
          transform_data_type: null,
          transform_scale: null,
          transform_offset: null,
          transform_negate: false,
          driver_config: { functionCode: 3, address: 511, quantity: 1 },
        });
      }
      if (batch) {
        await publishFixture(
          request,
          gateway,
          token,
          'POST',
          '/action',
          actionCreateRequest({
            target: { kind: 'parameters' },
            deviceId: device.id,
            name: 'Ordered three writes',
            command: 'triple',
            inputs: [0, 1, 2].map((address) => ({
              key: `w${address}`,
              name: `write ${address}`,
              required: true,
              dataType: 4,
              defaultValue: null,
              driverConfig: { functionCode: 6, address, quantity: 1 },
            })),
          }),
        );
      }
      const targets = await api(request, gateway, token, 'GET', '/point/list');
      const point = targets.find(
        (p: { key: string }) => p.key === 'recovered-register',
      );
      const unrelated = targets.find(
        (p: { key: string }) => p.key === 'free-register',
      );
      const actions = batch
        ? await api(
            request,
            gateway,
            token,
            'GET',
            `/action/by-device/${device.id}`,
          )
        : [];
      const action = actions.find(
        (a: { command: string }) => a.command === 'triple',
      );
      expect(point).toBeTruthy();
      if (batch) expect(action).toBeTruthy();
      if (exception) expect(unrelated).toBeTruthy();
      const channelDetail = () =>
        api(request, gateway, token, 'GET', `/channel/detail/${channel.id}`);
      await expect
        .poll(async () => {
          const current = await channelDetail();
          return current.connection_state?.phase;
        })
        .toBe('Connected');
      const detail = await channelDetail();
      expect(detail.configuration.state).toBe('active');
      expect(detail.configuration.desired_revision).toBe(
        detail.configuration.applied_revision,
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
        operation: batch ? 'action' : 'point_write',
        expected_channel_id: channel.id,
        expected_device_id: device.id,
        expected_configuration_revision: detail.configuration.applied_revision,
        target_id: batch ? action.id : point.id,
        input: batch ? { w0: 541, w1: 542, w2: 543 } : 542,
        idempotency_key: randomUUID(),
        timeout_ms: 8000,
      };
      const setup = '/commissioning/drafts';
      const stage = async () =>
        api(request, gateway, token, 'POST', setup, {
          protocol: 'iec104',
          request_id: randomUUID(),
          devices: [],
        });
      const source = interruption === 'pressure' ? await stage() : undefined;
      const issue = api(
        request,
        gateway,
        token,
        'POST',
        '/control/operations',
        intent,
      );
      if (source) {
        const headers = {
          Authorization: `Bearer ${token}`,
          'X-Gateway-Contract': 'boot',
          Origin: gateway.origin,
        };
        const full = await request.post(`${gateway.origin}/api${setup}`, {
          headers,
          data: { protocol: 'iec104', request_id: randomUUID(), devices: [] },
        });
        expect(full.status(), await full.text()).toBe(429);
        const fullBody = await full.json();
        expect(fullBody.resource).toBe('onboarding_sessions');
        const oversized = await request.post(
          `${gateway.origin}/api${setup}/${source.draft_id}/sources`,
          {
            headers,
            data: {
              label: 'Exceeded source',
              expected_draft_rev: '1',
              project: JSON.stringify({
                protocol: 'iec104',
                points: Array.from({ length: 512 }, (_, n) => ({
                  name: `Signal ${n}`,
                  key: `row_${n}`,
                  device: '4660',
                  data_type: 3,
                  driver_config: { ioa: n + 1, typeId: 11 },
                })),
              }),
            },
          },
        );
        expect(oversized.status(), await oversized.text()).toBe(413);
        expect(await oversized.json()).toMatchObject({
          resource: 'stored_source_bytes',
        });
        const original = await api(
          request,
          gateway,
          token,
          'GET',
          `${setup}/${source.draft_id}`,
        );
        expect(original).toMatchObject({ draft_rev: '1', sources: [] });
      }
      const issued = await issue;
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
      await expect.poll(relay.withheld, { intervals: [10, 20, 50] }).toBe(1);
      const database = resolve(gateway.directory, 'data/ng-gateway.db');
      const original = await stat(database, { bigint: true });
      const collision = async (credential: string) => {
        const result = await request.post(
          `${gateway.origin}/api/control/operations`,
          {
            headers: {
              'X-Gateway-Contract': 'boot',
              Authorization: `Bearer ${credential}`,
              Origin: gateway.origin,
            },
            data: {
              ...intent,
              operation: 'point_write',
              target_id: point.id,
              input: 710,
              idempotency_key: randomUUID(),
            },
          },
        );
        expect(result.status(), await result.text()).toBe(409);
      };
      if (exception) {
        await expect
          .poll(() => operation(token))
          .toMatchObject({ state: 'indeterminate' });
        const retained = await api(
          request,
          gateway,
          token,
          'GET',
          operationPath,
        );
        expect(retained.events).toContainEqual(
          expect.objectContaining({
            state: 'indeterminate',
            evidence: expect.objectContaining({
              protocol: 'modbus',
              acceptedRequests: batch ? 1 : 0,
              indeterminateRequests: 1,
              rejectedRequests: 0,
              notAttemptedRequests: batch ? 1 : 0,
              exception: expect.objectContaining({
                code: 11,
                requestIndex: batch ? 1 : 0,
              }),
            }),
          }),
        );
        await expect.poll(relay.recoveredWord).toBe(542);
        await collision(token);
        expect(relay.sendOriginal()).toBe(true);
        await expect.poll(relay.lateResponses).toBe(1);
        expect(await operation(token)).toMatchObject({
          state: 'indeterminate',
        });
        await gateway.restart();
      } else if (interruption === 'timeout') {
        // An independent endpoint has accepted the request, but the service
        // response cannot reach the gateway. Admission and retirement must
        // leave both the physical claim and its original deadline intact.
        expect(await operation(token)).toMatchObject({
          state: 'dispatching',
          deadline: issued.deadline,
          operation_id: issued.operation_id,
        });
        expect(Number.isFinite(Date.parse(issued.deadline))).toBe(true);
        const before = performance.now();
        const concurrent = await stage();
        await api(
          request,
          gateway,
          token,
          'DELETE',
          `${setup}/${concurrent.draft_id}?expected_draft_rev=1`,
        );
        const elapsed = performance.now() - before;
        expect(await operation(token)).toMatchObject({
          state: 'dispatching',
          deadline: issued.deadline,
          operation_id: issued.operation_id,
        });
        console.log(
          `commissioning-history-control-ms ${JSON.stringify({ count: 50_000, elapsed })}`,
        );
        await expect
          .poll(() => operation(token))
          .toMatchObject({ state: 'indeterminate' });
        await gateway.restart();
      } else {
        expect(await operation(token)).toMatchObject({
          state: 'dispatching',
          phase: 'parameterWrite',
        });
        await gateway.restartAfterCrash();
      }
      const restored = await stat(database, { bigint: true });
      expect([restored.dev, restored.ino]).toEqual([
        original.dev,
        original.ino,
      ]);
      let recoveredToken = await loginAdmin(request, gateway, password);
      if (interruption === 'timeout') {
        const retained = new DatabaseSync(database, { readOnly: true });
        try {
          expect(
            retained
              .prepare(
                "SELECT COUNT(*) AS n, sum(charged_bytes) AS original FROM commissioning_source WHERE source_id LIKE '00000000-0000-4000-8200-%' AND sealed=1",
              )
              .get(),
          ).toEqual({ n: 50_000, original: 25_600_000 });
        } finally {
          retained.close();
        }
      }
      await expect
        .poll(() => operation(recoveredToken))
        .toMatchObject({
          state: 'indeterminate',
          deadline: issued.deadline,
          operation_id: issued.operation_id,
        });
      if (source) {
        await gateway.restart(undefined, () =>
          restoreStoppedData(gateway.directory),
        );
        const after = await stat(database, { bigint: true });
        expect(after.ino).not.toEqual(original.ino);
        recoveredToken = await loginAdmin(request, gateway, password);
        expect(await operation(recoveredToken)).toMatchObject({
          state: 'indeterminate',
        });
        const resumedSetup = await api(
          request,
          gateway,
          recoveredToken,
          'GET',
          `${setup}/${source.draft_id}`,
        );
        expect(resumedSetup.draft_rev).toBe('1');
        await api(
          request,
          gateway,
          recoveredToken,
          'DELETE',
          `${setup}/${source.draft_id}?expected_draft_rev=1`,
        );
        const { capacity } = await api(
          request,
          gateway,
          recoveredToken,
          'GET',
          '/commissioning/options',
        );
        expect(capacity.onboarding.available).toBe('1');
        const replacement = await api(
          request,
          gateway,
          recoveredToken,
          'POST',
          setup,
          { protocol: 'iec104', request_id: randomUUID(), devices: [] },
        );
        expect(replacement.draft_id).not.toBe(source.draft_id);
      }
      const replay = await api(
        request,
        gateway,
        recoveredToken,
        'POST',
        '/control/operations',
        intent,
      );
      expect(replay.operation_id).toBe(issued.operation_id);
      const readCount = () =>
        peer.rows().filter((row) => row.function === 3).length;
      const beforeReplayRead = readCount();
      await expect.poll(readCount).toBeGreaterThan(beforeReplayRead);
      expect(relay.withheld()).toBe(1);
      const writes = peer.rows().filter((row) => row.function === 6);
      expect(writes).toMatchObject([
        ...(batch ? [{ address: 0, quantityOrValue: 541, writes: 1 }] : []),
        { address: 1, quantityOrValue: 542, writes: batch ? 2 : 1 },
      ]);
      if (exception) {
        await collision(recoveredToken);
        const other = await api(
          request,
          gateway,
          recoveredToken,
          'POST',
          '/control/operations',
          {
            ...intent,
            operation: 'point_write',
            target_id: unrelated.id,
            input: 623,
            idempotency_key: randomUUID(),
          },
        );
        await expect
          .poll(async () => {
            const result = await api(
              request,
              gateway,
              recoveredToken,
              'GET',
              `/control/operations/${other.operation_id}`,
            );
            return result.operation.state;
          })
          .toBe('serviceAccepted');
        await expect
          .poll(() =>
            peer
              .rows()
              .filter((row) => row.function === 6)
              .map((row) => row.address),
          )
          .toEqual(batch ? [0, 1, 511] : [1, 511]);
        expect(await operation(recoveredToken)).toMatchObject({
          state: 'indeterminate',
        });
      }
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
      if (interruption === 'timeout') {
        // The known peer has already responded, but the deployed driver still
        // owns this native request when termination reaches the real host.
        const probe = relay;
        const prior = probe.connections();
        probe.holdRead();
        await expect.poll(probe.heldReads, { intervals: [10, 20] }).toBe(1);
        const requested = performance.now();
        let atRest: number | undefined;
        await gateway.restart(undefined, () => {
          atRest = probe.connections();
          console.log(
            'commissioning-read-stop',
            JSON.stringify({
              prior,
              atRest,
              elapsed: performance.now() - requested,
            }),
          );
        });
        expect(atRest).toBe(prior);
        const consumed = readCount();
        await expect.poll(readCount).toBeGreaterThan(consumed);
        expect(probe.connections()).toBe(prior + 1);
        expect(probe.heldReads()).toBe(1);
        const resumed = await loginAdmin(request, gateway, password);
        expect(await operation(resumed)).toMatchObject({
          state: 'indeterminate',
          operation_id: issued.operation_id,
          deadline: issued.deadline,
        });
        expect(peer.rows().filter((row) => row.function === 6)).toHaveLength(1);
      }
    } finally {
      try {
        await relay?.stop();
      } finally {
        await peer.stop();
      }
    }
  });
}
