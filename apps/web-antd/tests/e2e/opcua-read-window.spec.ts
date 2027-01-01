import type {
  MonitorSample,
  WsMonitorView,
} from '@vben/types/generated/ws-monitor-view';

import { Buffer } from 'node:buffer';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  newChannelProposal,
  publishFixture,
  test,
} from './gateway';
import { startReference } from './reference-peer';

for (const mode of ['readWindow', 'tooManyOperations'] as const) {
  test(`OPC UA ${mode} retains a bounded original Read journey`, async ({
    gateway,
    page,
    request,
  }, testInfo) => {
    test.setTimeout(180_000);
    const python = process.env.NG_A4_OPCUA_PYTHON;
    test.skip(!python, 'Requires pinned independent FreeOpcUa 1.1.5');
    if (!python) throw new Error('Missing independent OPC UA peer');
    const listener = createServer();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing owned peer port');
    listener.close();
    await once(listener, 'close');
    const peer = startReference(
      'opcua-server',
      python,
      resolve(import.meta.dirname, 'fixtures/opcua_subscription_peer.py'),
      [String(address.port), mode],
    );
    let output = '';
    let admin: string | undefined;
    let channelId: number | undefined;
    let samples = new Map<string, MonitorSample>();
    let appliedVersion: string | undefined;
    page.on('websocket', (socket) => {
      if (new URL(socket.url()).pathname !== '/api/ws/monitor') return;
      // Keep this fixture independent of the product projection. Its single
      // device and sixteen small scalars must fit one original application.
      let current = new Map<string, MonitorSample>();
      let version: string | undefined;
      let pending:
        | undefined
        | {
            id: string;
            sequence: string;
            target: string;
            values: Map<string, MonitorSample>;
          };
      socket.on('framesent', (frame) => {
        if (typeof frame.payload !== 'string') return;
        const ack = JSON.parse(frame.payload);
        if (ack.type !== 'ack') return;
        if (!pending) throw new Error('No original Read observation for ACK');
        expect(ack.sequence).toBe(pending.sequence);
        expect(ack.receipts).toEqual([
          { transfer_id: pending.id, part: 0, state: 'applied' },
        ]);
        current = pending.values;
        version = pending.target;
        samples = current;
        appliedVersion = version;
        pending = undefined;
      });
      socket.on('framereceived', (frame) => {
        if (typeof frame.payload !== 'string') return;
        const decoded = JSON.parse(frame.payload) as {
          messages?: WsMonitorView[];
          sequence: string;
          type: string;
        };
        if (decoded.type !== 'batch' || !decoded.messages) return;
        expect(decoded.messages).toHaveLength(1);
        for (const message of decoded.messages) {
          if (message.type !== 'fragment')
            throw new Error('Expected a monitor fragment');
          const { header } = message;
          expect(pending).toBeUndefined();
          expect(message.boundary).toBe('last');
          expect([header.part, header.offset]).toEqual([0, 0]);
          if (header.transfer.kind === 'delta') {
            expect(header.transfer.base_version).toBe(version);
            if (
              version === undefined ||
              BigInt(header.version) <= BigInt(version)
            )
              throw new Error('Invalid Read delta generation');
          }
          const next =
            header.transfer.kind === 'snapshot'
              ? new Map<string, MonitorSample>()
              : new Map(current);
          const keys = new Set<string>();
          for (const change of message.changes) {
            if (change.scope !== 'telemetry')
              throw new Error('Unexpected Read namespace');
            const key =
              change.op === 'upsert'
                ? change.sample.point_key
                : change.point_key;
            expect(key).toMatch(/^wide-(?:\d|1[0-5])$/);
            expect(keys.has(key)).toBe(false);
            keys.add(key);
            if (change.op === 'upsert') next.set(key, change.sample);
            else next.delete(key);
          }
          expect(keys.size).toBe(header.totals.telemetry);
          pending = {
            id: header.transfer_id,
            sequence: decoded.sequence,
            target: header.version,
            values: next,
          };
        }
      });
    });
    for (const stream of [peer.stdout, peer.stderr])
      stream.on('data', (data: Buffer) => {
        if (Buffer.byteLength(output) + data.length > 8 * 1024 * 1024) {
          peer.kill('SIGTERM');
          throw new Error('Independent peer evidence limit exceeded');
        }
        output += data.toString();
      });
    try {
      await expect.poll(() => output).toContain('"event": "ready"');
      const { token, password } = await initializeAdmin(request, gateway);
      admin = token;
      await installNativeArtifact(
        request,
        gateway,
        token,
        'driver',
        'ng_driver_opcua',
      );
      const drivers = await api(request, gateway, token, 'GET', '/driver/list');
      const driver = drivers.find(
        (entry: { driverType: string }) => entry.driverType === 'opcua',
      );
      expect(driver).toBeTruthy();
      const configuration = {
        name: `opcua-${mode}`,
        driverId: driver.id,
        collectionType: 1,
        reportType: 1,
        period: 1000,
        connectionPolicy: {
          connectTimeoutMs: 5000,
          readTimeoutMs: 10_000,
          writeTimeoutMs: 2000,
        },
        driverConfig: {
          applicationName: 'Read window qualification',
          maxPendingServiceRequests: 5,
          applicationUri: 'urn:ng:a4:read-window',
          url: `opc.tcp://127.0.0.1:${address.port}/`,
          auth: { kind: 'anonymous' },
          securityPolicy: 0,
          securityMode: 1,
          sessionTimeout: 120_000,
          keepAliveInterval: 60_000,
        },
      };
      for (const maxConcurrentReads of [0, 65]) {
        const invalid = await request.post(newChannelProposal(gateway), {
          headers: {
            'X-Gateway-Contract': 'boot',
            Authorization: `Bearer ${token}`,
          },
          data: channelCreateRequest({
            ...configuration,
            driverConfig: { ...configuration.driverConfig, maxConcurrentReads },
          }),
        });
        expect(invalid.status(), await invalid.text()).toBe(422);
      }
      for (const maxPendingPublishRequests of [0, 65]) {
        const invalid = await request.post(newChannelProposal(gateway), {
          headers: {
            'X-Gateway-Contract': 'boot',
            Authorization: `Bearer ${token}`,
          },
          data: channelCreateRequest({
            ...configuration,
            driverConfig: {
              ...configuration.driverConfig,
              maxPendingPublishRequests,
            },
          }),
        });
        expect(invalid.status(), await invalid.text()).toBe(422);
      }
      for (const admission of [
        { maxPendingServiceRequests: 0 },
        { maxPendingServiceRequests: 1 },
        { maxPendingServiceRequests: 257 },
        { maxConcurrentReads: 4, maxPendingServiceRequests: 4 },
        { maxConcurrentReads: 64, maxPendingServiceRequests: 64 },
      ]) {
        const invalid = await request.post(newChannelProposal(gateway), {
          headers: {
            'X-Gateway-Contract': 'boot',
            Authorization: `Bearer ${token}`,
          },
          data: channelCreateRequest({
            ...configuration,
            driverConfig: { ...configuration.driverConfig, ...admission },
          }),
        });
        expect(invalid.status(), await invalid.text()).toBe(422);
      }
      expect(
        await api(request, gateway, token, 'GET', '/channel/list'),
      ).toEqual([]);
      await publishFixture(
        request,
        gateway,
        token,
        'POST',
        '/channel',
        channelCreateRequest(configuration),
      );
      const [channel] = await api(
        request,
        gateway,
        token,
        'GET',
        '/channel/list',
      );
      channelId = channel.id;
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channelId,
        device_name: 'Bounded Read memory',
        device_type: 'Independent FreeOpcUa',
        driver_config: {},
      });
      const [device] = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/${channelId}/sub-devices`,
      );
      for (let index = 0; index < 16; index += 1)
        await publishFixture(request, gateway, token, 'POST', '/point', {
          device_id: device.id,
          name: `Wide${index}`,
          key: `wide-${index}`,
          type: 1,
          data_type: 5,
          access_mode: 0,
          transform_negate: false,
          driver_config: {
            nodeId: `nsu=urn:ng:a4:physical-device;s=Wide${index}`,
          },
        });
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
        .getByText(`opcua-${mode}`, { exact: true })
        .click();
      await page.getByRole('combobox').nth(1).press('ArrowDown');
      await page
        .locator('.ant-select-dropdown:visible')
        .getByText('Bounded Read memory', { exact: true })
        .click();
      await page.getByRole('combobox').nth(1).press('Escape');
      for (const index of [0, 15])
        await expect(
          page
            .locator('tr')
            .filter({ has: page.getByText(`wide-${index}`, { exact: true }) })
            .locator('td')
            .nth(2),
        ).toHaveText(String(index), { timeout: 20_000 });
      await expect
        .poll(
          () =>
            Array.from({ length: 16 }, (_, index) => {
              const entry = samples.get(`wide-${index}`);
              return {
                value: entry?.value,
                freshness: entry?.freshness,
                quality: entry?.source_quality.validity,
              };
            }),
          { timeout: 20_000 },
        )
        .toEqual(
          Array.from({ length: 16 }, (_, index) => ({
            value: index,
            freshness: 'current',
            quality: 'good',
          })),
        );
      expect(appliedVersion).toBeDefined();
      expect(samples.size).toBe(16);
      await writeFile(
        testInfo.outputPath('complete-read-websocket-values.json'),
        JSON.stringify(Object.fromEntries(samples), null, 2),
      );
      const records = output
        .split('\n')
        .filter((line) => line.startsWith('{') && line.endsWith('}'))
        .map((line) => JSON.parse(line));
      if (mode === 'readWindow') {
        const sizes = records
          .filter((record) => record.event === 'receiveQueue')
          .map((record) => Number(record.size));
        expect(sizes.length).toBeGreaterThan(0);
        expect(Math.max(...sizes)).toBeLessThanOrEqual(4);
      }
      await page.screenshot({
        path: testInfo.outputPath('bounded-read-values.png'),
        fullPage: true,
      });
      await writeFile(
        testInfo.outputPath('native-read-observations.json'),
        JSON.stringify(records, null, 2),
      );
    } finally {
      if (admin && channelId)
        await publishFixture(
          request,
          gateway,
          admin,
          'PUT',
          '/channel/change-status',
          {
            id: channelId,
            status: 1,
          },
        );
      await writeFile(testInfo.outputPath('independent-peer.log'), output);
      if (peer.exitCode === null && peer.signalCode === null) {
        const exited = once(peer, 'exit');
        const timer = new AbortController();
        peer.kill('SIGTERM');
        try {
          const result = await Promise.race([
            exited,
            delay(10_000, undefined, { signal: timer.signal }).then(() => {
              peer.kill('SIGKILL');
              throw new Error('Independent peer did not stop');
            }),
          ]);
          expect(result[0]).toBe(0);
        } finally {
          timer.abort();
        }
      }
    }
  });
}
