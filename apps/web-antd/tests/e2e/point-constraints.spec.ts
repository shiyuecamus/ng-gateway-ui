import type { Locator } from '@playwright/test';

import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import process from 'node:process';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import { enterWorkspace } from './commissioning-workspace';
import {
  api,
  fixtureBasis,
  initializeAdmin,
  installNativeArtifact,
  publishFixture,
  test,
} from './gateway';

const worksheets = {
  dlt645: [
    ['bcd-valid', true],
    ['bcd-width', false],
    ['bcd-short', true],
    ['bcd-long', false],
    ['bcd-space', false],
  ],
  dnp3: [
    ['bo-read', true],
    ['bo-write', true],
    ['bo-mixed', false],
    ['bo-zero', false],
    ['bo-high', true],
    ['bo-over', false],
    ['octets', true],
    ['octets-number', false],
    ['frozen', true],
    ['frozen-text', false],
  ],
} as const;

async function workbook(key: string, entity: 'action' | 'point' = 'point') {
  const peer = process.env.NG_GATEWAY_VERIFICATION_PEER;
  if (
    !peer ||
    !peer.startsWith('/') ||
    (await realpath(peer)) !== peer ||
    createHash('sha256')
      .update(await readFile(peer))
      .digest('hex') !== process.env.NG_GATEWAY_VERIFICATION_PEER_SHA256
  )
    throw new Error('Independent workbook producer unavailable');
  return execFileSync(peer, ['commissioning-sheet', `${entity}-${key}`], {
    maxBuffer: 1024 * 1024,
    timeout: 10_000,
  });
}

for (const protocol of ['dlt645', 'dnp3'] as const) {
  for (const entry of ['workbook', 'form', 'parameters'] as const)
    test(`Point constraints on installed ${protocol} ${entry}`, async ({
      gateway,
      page,
      request,
    }) => {
      test.setTimeout(120_000);
      const { token, password } = await initializeAdmin(request, gateway);
      const headers = {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
        Origin: gateway.origin,
      };
      const get = (path: string) => api(request, gateway, token, 'GET', path);
      await installNativeArtifact(
        request,
        gateway,
        token,
        'driver',
        `ng_driver_${protocol}`,
      );
      const drivers = await get('/driver/list');
      const driver = drivers.find(
        (d: { driverType: string }) => d.driverType === protocol,
      );
      const numeric = protocol === 'dlt645';
      const channelName = `Point constraints ${protocol}`;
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
          collectionType: numeric ? 1 : 0,
          reportType: 0,
          period: numeric ? 500 : null,
          connectionPolicy: {
            connectTimeoutMs: 3000,
            readTimeoutMs: 3000,
            writeTimeoutMs: 1000,
          },
          driverConfig: numeric
            ? {
                version: 2007,
                connection: { kind: 'tcp', host: '127.0.0.1', port: 3300 },
                wakeupPreamble: [254, 254, 254, 254],
                maxResponseFrames: 8,
                maxResponseBytes: 1600,
                maxNoiseBytes: 1024,
                maxPendingRequests: 32,
              }
            : {
                connection: { type: 'tcp', host: '127.0.0.1', port: 20_000 },
                localAddr: 2,
                remoteAddr: 1,
                responseTimeoutMs: 1000,
                integrityScanIntervalMs: 500,
                eventScanIntervalMs: 100,
                maxPoints: 64,
                maxReadFragments: 16,
                maxReadBytes: 65_536,
                maxFragmentObjects: 128,
                maxFragmentBytes: 65_536,
              },
        }),
      );
      const [channel] = await get('/channel/list');
      expect(channel.status).toBe(1);
      const deviceName = `Contract device ${protocol}`;
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: deviceName,
        device_type: 'bench',
        driver_config: numeric
          ? {
              address: '000000000001',
              password: '00000000',
              operatorCode: '00000000',
            }
          : {},
      });
      const [device] = await get(`/channel/${channel.id}/sub-devices`);
      const basic = {
        device_id: device.id,
        type: 1,
        unit: null,
        min_value: null,
        max_value: null,
        transform_data_type: null,
        transform_scale: null,
        transform_offset: null,
        transform_negate: false,
        access_mode: 0,
      };
      const driverConfig = numeric
        ? {
            di: '00000100',
            bcdBytes: 1,
            decimals: 2,
            bcdUnit: 'kWh',
            bcdSigned: false,
          }
        : { group: 10, index: 0 };
      const point = {
        ...basic,
        name: 'Reference reading',
        key: 'reference_reading',
        data_type: numeric ? 10 : 0,
        driver_config: driverConfig,
      };
      await publishFixture(request, gateway, token, 'POST', '/point', point);
      if (entry === 'workbook') {
        const basis = await fixtureBasis(
          request,
          gateway,
          token,
          'POST',
          '/point',
          point,
        );
        const proposal = async (
          label: string,
          data: unknown,
          accepted: boolean,
        ) => {
          const response = await request.post(
            `${gateway.origin}/api/point?request_id=${randomUUID()}&expected=${basis}`,
            { headers, data },
          );
          const code = response.status();
          expect.soft(code, label).toBe(accepted ? 200 : 422);
        };
        if (numeric) {
          for (const [key, unit, decimals, accepted] of [
            ['width', 'kWh', 3, false],
            ['space', ' kWh ', 2, false],
            ['short', '表'.repeat(21), 2, true],
            ['long', '表'.repeat(22), 2, false],
          ] as const) {
            await proposal(
              key,
              {
                ...point,
                name: key,
                key,
                driver_config: {
                  ...driverConfig,
                  di: '00000200',
                  decimals,
                  bcdUnit: unit,
                },
              },
              accepted,
            );
          }
        } else {
          const control = {
            group: 10,
            index: 17,
            controlMode: 'selectBeforeOperate',
            crobCount: 1,
            crobOnTimeMs: 1357,
            crobOffTimeMs: 2468,
          };
          for (const [key, kind, access, config, ok] of [
            ['relay', 2, 1, control, true],
            ['combined', 2, 2, control, false],
            ['octets', 11, 0, { group: 110, index: 8 }, true],
            ['octets_number', 4, 0, { group: 110, index: 9 }, false],
            ['frozen', 6, 0, { group: 21, index: 7 }, true],
            ['frozen_text', 11, 0, { group: 21, index: 10 }, false],
          ] as const) {
            await proposal(
              key,
              {
                ...point,
                name: key,
                key,
                data_type: kind,
                access_mode: access,
                driver_config: config,
              },
              ok,
            );
          }
        }
        const inspect = async (
          entity: 'action' | 'point',
          key: string,
          valid: boolean,
          rows: number,
        ) => {
          const buffer = await workbook(key, entity);
          const upload = (part: string) =>
            request.post(
              `${gateway.origin}/api/device/${device.id}/import-${entity}-${part}`,
              {
                headers,
                multipart: {
                  file: {
                    buffer,
                    name: 'rows.xlsx',
                    mimeType:
                      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  },
                },
              },
            );
          const preview = await upload('preview');
          const body = await preview.json();
          const review = await upload(
            `review?request_id=${randomUUID()}&expected=${basis}`,
          );
          expect.soft(preview.status(), key).toBe(200);
          expect.soft(body.data?.totalRows, key).toBe(rows);
          if (valid) expect.soft(body.data?.invalid, key).toBe(0);
          else expect.soft(body.data?.invalid, key).toBeGreaterThan(0);
          expect.soft(review.status(), key).toBe(valid ? 200 : 422);
        };
        for (const [key, valid] of worksheets[protocol]) {
          await inspect('point', key, valid, 1);
        }
        const input = (
          key: string,
          data_type: number,
          driver_config: Record<string, unknown>,
        ) => ({
          name: key,
          key,
          data_type,
          required: true,
          default_value: null,
          min_value: null,
          max_value: null,
          transform_data_type: null,
          transform_scale: null,
          transform_offset: null,
          transform_negate: false,
          driver_config,
        });
        const relay = (
          index: number,
          mode = 'directOperate',
          kind = 2,
          on = 4_294_967_295,
          key = 'first',
        ) =>
          input(key, kind, {
            group: 12,
            index,
            controlMode: mode,
            crobCount: 1,
            crobOnTimeMs: on,
            crobOffTimeMs: 0,
          });
        const second = (index: number, mode: string) =>
          relay(index, mode, 2, 45, 'second');
        const meter = (kind: number, functionCode: number) =>
          input('value', kind, { functionCode });
        const write = (decimals: number) =>
          input('value', 10, {
            ...driverConfig,
            functionCode: 20,
            di: '00000300',
            decimals,
          });
        const actions: [string, boolean, ReturnType<typeof input>[]][] = numeric
          ? [
              ['meter-write', true, [write(2)]],
              ['meter-width', false, [write(3)]],
              ['meter-freeze', true, [meter(11, 22)]],
              ['meter-freeze-bool', false, [meter(0, 22)]],
              ['meter-clear', true, [meter(0, 26)]],
              ['meter-clear-text', false, [meter(11, 26)]],
            ]
          : [
              ['relay', true, [relay(5)]],
              [
                'relay-over',
                false,
                [relay(5, 'directOperate', 2, 4_294_967_296)],
              ],
              ['relay-wrong', false, [relay(5, 'directOperate', 0, 122)]],
              ['relay-pair', true, [relay(5), second(6, 'directOperate')]],
              [
                'relay-mix',
                false,
                [relay(5), second(6, 'selectBeforeOperate')],
              ],
              [
                'relay-duplicate',
                false,
                [relay(5), second(5, 'directOperate')],
              ],
              ['restart', true, [input('first', 0, { group: 200, index: 0 })]],
              [
                'restart-address',
                false,
                [input('first', 0, { group: 200, index: 1 })],
              ],
              [
                'restart-wrong',
                false,
                [input('first', 2, { group: 201, index: 0 })],
              ],
              [
                'analog',
                true,
                [
                  input('first', 5, {
                    group: 41,
                    index: 5,
                    controlMode: 'directOperate',
                  }),
                ],
              ],
            ];
        for (const [key, valid, inputs] of actions) {
          await inspect('action', key, valid, inputs.length);
          const response = await request.post(
            `${gateway.origin}/api/action?request_id=${randomUUID()}&expected=${basis}`,
            {
              headers,
              data: {
                name: key,
                command: `cmd_${key.replaceAll('-', '_')}`,
                device_id: device.id,
                target: { kind: 'parameters' },
                inputs,
              },
            },
          );
          const code = response.status();
          expect.soft(code, key).toBe(valid ? 200 : 422);
        }
        expect(await get('/action/list')).toHaveLength(0);
        expect(await get('/point/list')).toHaveLength(1);
        return;
      }
      await page.setViewportSize({ width: 1560, height: 1050 });
      await enterWorkspace(page, gateway, password);
      if (entry === 'parameters') {
        const parameter = (name: string, index: number) => ({
          name,
          key: name,
          data_type: numeric ? 10 : 2,
          required: true,
          default_value: null,
          min_value: null,
          max_value: null,
          transform_data_type: null,
          transform_scale: null,
          transform_offset: null,
          transform_negate: false,
          driver_config: numeric
            ? { ...driverConfig, functionCode: 20, di: '00000300' }
            : {
                group: 12,
                index,
                controlMode: 'directOperate',
                crobCount: 1,
                crobOnTimeMs: 120,
                crobOffTimeMs: 0,
              },
        });
        await publishFixture(request, gateway, token, 'POST', '/action', {
          name: 'Output guard',
          command: 'output_guard',
          device_id: device.id,
          target: { kind: 'parameters' },
          inputs: numeric
            ? [parameter('Primary', 5)]
            : [parameter('Primary', 5), parameter('Secondary', 6)],
        });
        let proposals = 0;
        page.on('request', (r) => {
          if (
            new URL(r.url()).pathname === '/api/action' &&
            r.method() === 'PUT'
          )
            proposals++;
        });
        const confirm = (drawer: Locator) =>
          drawer
            .getByRole('button', { name: /确\s*定|确\s*认/ })
            .last()
            .click();
        const field = numeric ? /BCD 小数位/ : /CROB 接通时间/;
        const open = async () => {
          await page.goto(`${gateway.origin}/#/southward/channel`);
          await page
            .locator('tr')
            .filter({ hasText: channelName })
            .locator('button[code="subDevice"]')
            .click();
          await page
            .locator('tr')
            .filter({ hasText: deviceName })
            .locator('button[code="actionManagement"]')
            .click();
          await page
            .locator('tr')
            .filter({ hasText: 'Output guard' })
            .locator('button[code="edit"]')
            .click();
          const drawer = page
            .getByRole('dialog')
            .filter({ has: page.locator('tr').filter({ hasText: 'Primary' }) })
            .last();
          const openParameter = async () => {
            await drawer
              .locator('tr')
              .filter({ hasText: numeric ? 'Primary' : 'Secondary' })
              .locator('button[code="edit"]')
              .click();
            const parameterEditor = page
              .getByRole('dialog')
              .filter({ has: page.getByRole('spinbutton', { name: field }) })
              .last();
            await expect(
              parameterEditor.getByRole('spinbutton', { name: field }),
            ).toBeVisible();
            return parameterEditor;
          };
          return { drawer, openParameter };
        };
        const { drawer, openParameter } = await open();
        const param = await openParameter();
        const spin = (item: Locator) =>
          item.getByRole('spinbutton', { name: field });
        await expect(spin(param)).toHaveValue(numeric ? '2' : '120');
        if (numeric) {
          await spin(param).fill('3');
          await confirm(param);
          await expect(
            param.getByText(/小数位数不能超过/).first(),
          ).toBeVisible();
          await spin(param).fill('1');
          await confirm(param);
        } else {
          const index = param.getByRole('spinbutton', { name: /索引/ });
          await expect(index).toHaveValue('6');
          await index.fill('5');
          await confirm(param);
          await expect(param).toBeHidden();
          await confirm(drawer);
          await expect(page.getByText(/输出地址不能重复/).last()).toBeVisible();
          const corrected = await openParameter();
          const address = corrected.getByRole('spinbutton', { name: /索引/ });
          await expect(address).toHaveValue('5');
          await address.fill('6');
          await spin(corrected).fill('4294967295');
          await confirm(corrected);
          await expect(corrected).toBeHidden();
        }
        await expect(param).toBeHidden();
        expect(proposals).toBe(0);
        await confirm(drawer);
        await expect(page.getByTestId('edit-publish')).toBeEnabled();
        await page.getByTestId('edit-publish').click();
        await expect(page.getByTestId('edit-review')).toContainText(
          '已应用停用配置',
        );
        await page.reload();
        const again = await open();
        const reopened = await again.openParameter();
        await expect(spin(reopened)).toHaveValue(numeric ? '1' : '4294967295');
        expect(proposals).toBe(1);
        return;
      }
      const edit = async () => {
        await page.goto(`${gateway.origin}/#/southward/channel`);
        await page
          .locator('tr')
          .filter({ hasText: channelName })
          .locator('button[code="subDevice"]')
          .click();
        await page
          .locator('tr')
          .filter({ hasText: deviceName })
          .locator('button[code="pointManagement"]')
          .click();
        await page
          .locator('tr')
          .filter({ hasText: 'Reference reading' })
          .locator('button[code="edit"]')
          .click();
        const drawer = page
          .getByRole('dialog')
          .filter({ hasText: '缩放倍率' })
          .last();
        await expect(
          drawer.getByRole('textbox', { name: /^\*?\s*名称$/ }),
        ).toHaveValue('Reference reading');
        return drawer;
      };
      const drawer = await edit();
      let proposals = 0;
      page.on('request', (r) => {
        if (new URL(r.url()).pathname === '/api/point' && r.method() === 'PUT')
          proposals++;
      });
      const confirm = () =>
        drawer
          .getByRole('button', { name: /确\s*定|确\s*认/ })
          .last()
          .click();
      const persist = async () => {
        await confirm();
        await expect(page.getByTestId('edit-publish')).toBeEnabled();
        await page.getByTestId('edit-publish').click();
        await expect(page.getByTestId('edit-review')).toContainText(
          '已应用停用配置',
        );
        await page.reload();
        return edit();
      };
      if (numeric) {
        const decimals = drawer.getByRole('spinbutton', { name: /BCD 小数位/ });
        await expect(decimals).toHaveValue('2');
        await decimals.fill('3');
        await confirm();
        await expect
          .soft(drawer.getByText(/小数位数不能超过/).first())
          .toBeVisible({ timeout: 1500 });
        expect.soft(proposals).toBe(0);
        await decimals.fill('2');
        const unit = drawer.getByRole('textbox', { name: /BCD 原生单位/ });
        for (const invalid of ['表'.repeat(22), ' kWh ']) {
          await unit.fill(invalid);
          await confirm();
          await expect(drawer.getByText(/单位须占/).first()).toBeVisible();
          expect(proposals).toBe(0);
        }
        await unit.fill('表'.repeat(21));
        const opened = await persist();
        await expect(
          opened.getByRole('textbox', { name: /BCD 原生单位/ }),
        ).toHaveValue('表'.repeat(21));
        await expect(
          opened.getByRole('spinbutton', { name: /BCD 小数位/ }),
        ).toHaveValue('2');
        await expect(
          opened.getByRole('spinbutton', { name: /BCD 字节宽度/ }),
        ).toHaveValue('1');
        expect(proposals).toBe(1);
      } else {
        const choose = async (name: RegExp, target: string) => {
          const select = drawer
            .locator('.ant-select-selector')
            .filter({ has: page.getByRole('combobox', { name }) })
            .first();
          await select.click();
          await page
            .locator('.ant-select-item-option-content:visible')
            .filter({ hasText: new RegExp(`^${target}$`) })
            .last()
            .click();
          await expect(select).toContainText(target);
        };
        const mode = drawer.getByRole('combobox', { name: /输出控制模式/ });
        const count = drawer.getByRole('spinbutton', { name: /CROB 次数/ });
        await choose(/数据类型$/, 'uint8');
        await choose(/访问模式/, '只写');
        await expect(mode).toBeVisible();
        await expect(count).toBeVisible();
        await choose(/输出控制模式/, '选择后执行');
        await choose(/访问模式/, '读写');
        await expect(count).toHaveCount(0);
        await expect.soft(mode).toHaveCount(0, { timeout: 2000 });
        await confirm();
        await expect
          .soft(drawer.getByText(/不支持此对象组/).first())
          .toBeVisible({ timeout: 1600 });
        expect.soft(proposals).toBe(0);
        await choose(/访问模式/, '只写');
        await expect(mode).toBeVisible();
        await choose(/输出控制模式/, '选择后执行');
        await count.fill('1');
        await drawer
          .getByRole('spinbutton', { name: /CROB 接通时间/ })
          .fill('1357');
        await drawer
          .getByRole('spinbutton', { name: /CROB 断开时间/ })
          .fill('2468');
        const reopened = await persist();
        await expect(
          reopened.getByRole('spinbutton', { name: /CROB 接通时间/ }),
        ).toHaveValue('1357');
        await expect(
          reopened.getByRole('spinbutton', { name: /CROB 断开时间/ }),
        ).toHaveValue('2468');
        await choose(/访问模式/, '只读');
        await choose(/数据类型$/, 'boolean');
        await expect(mode).toHaveCount(0);
        await expect(count).toHaveCount(0);
        await persist();
        const [saved] = await get('/point/list');
        const detail = await get(`/point/detail/${saved.id}`);
        expect(detail.driver_config).toEqual({ group: 10, index: 0 });
        expect(proposals).toBe(2);
      }
    });
}

// Exercise the shipped editors against the same installed native factories.
// No channel in this suite is enabled or allowed to start a network session.
for (const protocol of ['cjt188', 's7', 'mc', 'ethernet-ip'] as const) {
  test(`Installed ${protocol} editor and review enforce the same driver constraints`, async ({
    gateway,
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const { token, password } = await initializeAdmin(request, gateway);
    const get = (path: string) => api(request, gateway, token, 'GET', path);
    const name = `Constraint check ${protocol}`;
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      `ng_driver_${protocol.replace('-', '_')}`,
    );
    const installed = await get('/driver/list');
    const driver = installed.find(
      (row: { driverType: string }) => row.driverType === protocol,
    );
    expect(driver).toBeTruthy();
    const endpoint = { host: '127.0.0.1', port: 33_001 };
    const route = { network: 0, pc: 255, moduleIo: 1023, station: 0 };
    const configs = {
      cjt188: {
        profile: 'standard2018',
        connection: { kind: 'tcp', ...endpoint },
        wakeupPreamble: [254, 254, 254, 254],
        idleMs: 30,
        maxNoiseBytes: 1024,
        maxPendingRequests: 32,
      },
      s7: {
        cpu: 5,
        ...endpoint,
        tsap: { kind: 'rackSlot', rack: 0, slot: 1 },
        preferredPduSize: 240,
        preferredAmqCaller: 2,
        preferredAmqCallee: 80,
      },
      mc: {
        ...endpoint,
        series: 'a',
        frame: '1e',
        route,
        connectionCount: 2,
        maxBytesPerFrame: 256,
      },
      'ethernet-ip': {
        ...endpoint,
        controllerProfile: 'countedScalar',
        controllerIdentity: {
          vendorId: 1,
          deviceType: 14,
          productCode: 4660,
          revisionMajor: 32,
          revisionMinor: 2,
          serialNumber: 1_985_229_328,
        },
        backplaneSlot: 0,
        messageMode: 'unconnectedSend',
        stringEncoding: 'latin1',
        maxStringBytes: 255,
        timeout: 1500,
        poolSize: 2,
        batchSize: 1,
        maxPoints: 64,
        maxResponseBytes: 65_535,
        maxPendingBytes: 8 * 1024 * 1024,
      },
    };
    const input = {
      name,
      driverId: driver.id,
      status: 1,
      collectionType: 1,
      period: 500,
      reportType: protocol === 'ethernet-ip' ? 1 : 0,
      connectionPolicy: {
        connectTimeoutMs: 3000,
        readTimeoutMs: 3000,
        writeTimeoutMs: 3000,
      },
      driverConfig: configs[protocol],
    };
    const headers = {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${token}`,
      Origin: gateway.origin,
    };
    const reject = async (path: string, data: unknown) => {
      const expected = await fixtureBasis(
        request,
        gateway,
        token,
        'POST',
        path,
        data,
      );
      const response = await request.post(`${gateway.origin}/api${path}`, {
        headers,
        data,
        params: { expected, request_id: randomUUID() },
      });
      expect(response.status(), await response.text()).toBe(422);
    };
    if (protocol === 'mc') {
      for (const change of [
        { frame: '4e' },
        { route: { ...route, network: 1 } },
        { maxPointsPerBatch: 257 },
      ]) {
        await reject(
          '/channel',
          channelCreateRequest({
            ...input,
            driverConfig: { ...configs.mc, ...change },
          }),
        );
      }
    }
    if (protocol === 'ethernet-ip') {
      await reject(
        '/channel',
        channelCreateRequest({
          ...input,
          driverConfig: { ...configs[protocol], messageMode: 'directCip' },
        }),
      );
    }
    await publishFixture(
      request,
      gateway,
      token,
      'POST',
      '/channel',
      channelCreateRequest(input),
    );
    const [channel] = await get('/channel/list');
    expect(channel.status).toBe(1);
    const byPoint = protocol === 'cjt188' || protocol === 's7';
    const deviceName = 'Isolated station';
    const pointName = 'Reference reading';
    if (byPoint) {
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: deviceName,
        device_type: 'bench',
        driver_config:
          protocol === 'cjt188'
            ? { meterType: 16, address: '00000000000001' }
            : {},
      });
      const [device] = await get(`/channel/${channel.id}/sub-devices`);
      const seed = {
        device_id: device.id,
        name: pointName,
        key: 'reference',
        type: 1,
        data_type: protocol === 's7' ? 0 : 10,
        access_mode: 0,
        unit: null,
        min_value: null,
        max_value: null,
        transform_data_type: null,
        transform_scale: null,
        transform_offset: null,
        transform_negate: false,
      };
      const invalid =
        protocol === 's7'
          ? [{ address: 'DB1.DBX8.8' }, { address: 'DB1.INT0.1' }]
          : [
              { di: '901F', fieldKey: ' current_flow ' },
              { di: '901F', fieldKey: '  ' },
            ];
      for (const driver_config of invalid)
        await reject('/point', { ...seed, driver_config });
      await publishFixture(request, gateway, token, 'POST', '/point', {
        ...seed,
        driver_config:
          protocol === 's7'
            ? { address: 'DB1.DBX8.3' }
            : { di: '901F', fieldKey: 'current_flow' },
      });
    }
    await page.setViewportSize({ width: 1560, height: 1050 });
    await enterWorkspace(page, gateway, password);
    const open = async () => {
      await page.goto(`${gateway.origin}/#/southward/channel`);
      const channelRow = page.locator('tr').filter({ hasText: name });
      if (byPoint) {
        await channelRow.locator('button[code="subDevice"]').click();
        await page
          .locator('tr')
          .filter({ hasText: deviceName })
          .locator('button[code="pointManagement"]')
          .click();
        await page
          .locator('tr')
          .filter({ hasText: pointName })
          .locator('button[code="edit"]')
          .click();
        const editor = page
          .getByRole('dialog')
          .filter({ hasText: '缩放倍率' })
          .last();
        await expect(
          editor.getByRole('textbox', { name: /^\*?\s*名称$/ }),
        ).toHaveValue(new RegExp(pointName));
        return editor;
      }
      await channelRow.locator('button[code="edit"]').click();
      const editor = page.getByRole('dialog').last();
      for (let step = 0; step < 2; step++)
        await editor.getByRole('button', { name: '下一步' }).click();
      return editor;
    };
    const editor = await open();
    const changes: number[] = [];
    page.on('response', (r) => {
      if (
        new URL(r.url()).pathname ===
          (byPoint ? '/api/point' : '/api/channel') &&
        r.request().method() === 'PUT'
      )
        changes.push(r.status());
    });
    const submit = () =>
      editor
        .getByRole('button', {
          name: byPoint ? /确\s*定|确\s*认/ : /^提\s*交$/,
        })
        .last()
        .click();
    const persist = async () => {
      await submit();
      await expect
        .poll(
          async () =>
            changes.length > 0 ||
            (await editor.locator('[aria-invalid="true"]').count()) > 0,
        )
        .toBe(true);
      const invalid = await editor
        .locator('[aria-invalid="true"]')
        .evaluateAll((items) =>
          items.map((item) => item.id || item.getAttribute('name')),
        );
      expect(invalid).toEqual([]);
      expect(changes).toEqual([200]);
      await expect(page.getByTestId('edit-publish')).toBeEnabled();
      await page.getByTestId('edit-publish').click();
      await expect(page.getByTestId('edit-review')).toContainText(
        '已应用停用配置',
      );
      await page.reload();
      return open();
    };
    if (byPoint) {
      const label = protocol === 's7' ? /S7 地址/ : /字段键/;
      const field = editor.getByRole('textbox', { name: label });
      const valid = protocol === 's7' ? 'DB1.DBX8.3' : 'current_flow';
      await expect(field).toHaveValue(valid);
      await field.fill(protocol === 's7' ? 'DB1.DBX8.8' : ' current_flow ');
      await submit();
      await expect
        .poll(
          async () =>
            changes.length > 0 ||
            (await editor.locator('[aria-invalid="true"]').count()) > 0,
        )
        .toBe(true);
      await expect(editor.locator('[aria-invalid="true"]').first()).toBeVisible(
        { timeout: 1500 },
      );
      expect(changes).toEqual([]);
      await field.fill(valid);
      await editor
        .getByRole('textbox', { name: /^\*?\s*名称$/ })
        .fill(`${pointName} verified`);
      const reopened = await persist();
      await expect(reopened.getByRole('textbox', { name: label })).toHaveValue(
        valid,
      );
      await expect(
        reopened.getByRole('textbox', { name: /^\*?\s*名称$/ }),
      ).toHaveValue(`${pointName} verified`);
    } else if (protocol === 'ethernet-ip') {
      const slot = editor.getByRole('spinbutton', { name: /背板插槽/ });
      await expect(slot).toHaveValue('0');
      await editor
        .getByRole('combobox', { name: /消息方式/ })
        .press('ArrowDown');
      await page
        .locator('.ant-select-dropdown:visible')
        .getByText('直接 CIP', { exact: true })
        .click();
      await expect(
        editor
          .locator('.ant-select-selector')
          .filter({ has: page.getByRole('combobox', { name: /消息方式/ }) }),
      ).toContainText('直接 CIP');
      await expect(slot).toHaveCount(0);
      const reopened = await persist();
      await expect(
        reopened.getByRole('spinbutton', { name: /背板插槽/ }),
      ).toHaveCount(0);
      const { driver_config: config } = await get(
        `/channel/detail/${channel.id}`,
      );
      expect(config.messageMode).toBe('directCip');
      expect(config.backplaneSlot ?? null).toBeNull();
      for (const implicit of [
        'maxVariableBytes',
        'maxMetadataBytes',
        'maxMetadataEntries',
        'maxMetadataExchanges',
      ])
        expect(config).not.toHaveProperty(implicit);
      expect(config.controllerIdentity).toEqual(
        configs[protocol].controllerIdentity,
      );
    } else {
      const cap = editor.getByRole('spinbutton', { name: /批次点数上限/ });
      await expect(cap).toBeVisible();
      await cap.fill('257');
      await submit();
      await expect
        .poll(
          async () =>
            changes.length > 0 ||
            (await editor.locator('[aria-invalid="true"]').count()) > 0,
        )
        .toBe(true);
      await expect(editor.locator('[aria-invalid="true"]').first()).toBeVisible(
        { timeout: 1500 },
      );
      expect(changes).toEqual([]);
      await cap.fill('256');
      const reopened = await persist();
      await expect(
        reopened.getByRole('spinbutton', { name: /批次点数上限/ }),
      ).toHaveValue('256');
    }
    expect(changes).toEqual([200]);
    const [saved] = await get('/channel/list');
    expect(saved.status).toBe(1);
  });
}
