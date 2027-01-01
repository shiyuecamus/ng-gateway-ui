import type { WsMonitorView } from '@vben/types/generated/ws-monitor-view';

import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

import { expect } from '@playwright/test';

import { actionCreateRequest } from '../../src/api/core/action-configuration';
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

for (const mode of [
  'capacity',
  'rejected',
  'delayed',
  'uncorrelated',
  'malformedAckResults',
  'healthy',
  'polling',
] as const) {
  test(`OPC UA ${mode} subscription establishment through Core and independent server`, async ({
    gateway,
    page,
    request,
  }, testInfo) => {
    test.setTimeout(180_000);
    const python = process.env.NG_A4_OPCUA_PYTHON;
    test.skip(!python, 'Requires the pinned independent asyncua 1.1.5 server');
    if (!python) throw new Error('Missing independent OPC UA peer');
    const listener = createServer();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing owned OPC UA port');
    const port = address.port;
    listener.close();
    await once(listener, 'close');
    const peer = startReference(
      'opcua-server',
      python,
      resolve(import.meta.dirname, 'fixtures/opcua_subscription_peer.py'),
      [String(port), mode],
    );
    let output = '';
    const records = () =>
      output
        .split('\n')
        .filter((line) => line.startsWith('{') && line.endsWith('}'))
        .map((line) => JSON.parse(line));
    const writes = () =>
      records().filter((record) => record.event === 'writeValues').length;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let admin: string | undefined;
    let channelId: number | undefined;
    for (const stream of [peer.stdout, peer.stderr])
      stream.on('data', (data: Buffer) => {
        if (Buffer.byteLength(output) + data.length > 8 * 1024 * 1024) {
          peer.kill('SIGTERM');
          throw new Error('OPC UA peer exceeded its evidence limit');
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
        status: 1,
        collectionType: mode === 'polling' ? 1 : 0,
        period: mode === 'polling' ? 250 : null,
        reportType: 1,
        connectionPolicy: {
          connectTimeoutMs: 2500,
          readTimeoutMs: 2000,
          writeTimeoutMs: 2000,
          backoff: {
            maxAttempts: mode === 'healthy' || mode === 'polling' ? 10 : 0,
          },
        },
        driverConfig: {
          applicationName: 'A4 subscription acceptance',
          maxPendingPublishRequests: 2,
          applicationUri: 'urn:ng:a4:client',
          url: `opc.tcp://127.0.0.1:${port}/`,
          auth: { kind: 'anonymous' },
          securityPolicy: 0,
          securityMode: 1,
          subscribeBatchSize: 2,
          ...(mode === 'healthy'
            ? {
                samplingIntervalMs: 75,
                publishingIntervalMs: 250,
                monitoredQueueSize: 4,
                discardOldest: true,
              }
            : {}),
          sessionTimeout: 10_000,
          keepAliveInterval: 1000,
        },
      };
      const legacy = await request.post(newChannelProposal(gateway), {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: channelCreateRequest({
          ...configuration,
          driverConfig: { ...configuration.driverConfig, readMode: 0 },
        }),
      });
      expect(legacy.status(), await legacy.text()).toBe(422);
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
        channel_id: channel.id,
        device_name: 'Independent OPC UA memory',
        device_type: 'FreeOpcUa 1.1.5',
        driver_config: {},
      });
      const [device] = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/${channel.id}/sub-devices`,
      );
      for (const name of ['First', 'Second'])
        await publishFixture(request, gateway, token, 'POST', '/point', {
          device_id: device.id,
          name,
          key: name.toLowerCase(),
          type: 1,
          data_type: 5,
          access_mode: 2,
          transform_negate: false,
          transform_data_type:
            (mode === 'healthy' || mode === 'polling') && name === 'First'
              ? 10
              : null,
          transform_scale:
            (mode === 'healthy' || mode === 'polling') && name === 'First'
              ? 2
              : null,
          driver_config: { nodeId: `nsu=urn:ng:a4:physical-device;s=${name}` },
        });
      if (mode === 'healthy' || mode === 'polling') {
        for (const [name, dataType] of [
          ['Exact', 7],
          ['Unsigned', 8],
          ['Extended', 14],
        ] as const)
          await publishFixture(request, gateway, token, 'POST', '/point', {
            device_id: device.id,
            name,
            key: name.toLowerCase(),
            type: 1,
            data_type: dataType,
            access_mode: 2,
            transform_negate: false,
            driver_config: {
              nodeId: `nsu=urn:ng:a4:physical-device;s=${name}`,
            },
          });
        await publishFixture(request, gateway, token, 'POST', '/point', {
          device_id: device.id,
          name: 'First alias',
          key: 'alias',
          type: 1,
          data_type: 5,
          access_mode: 0,
          transform_negate: false,
          transform_data_type: 10,
          transform_scale: 3,
          driver_config: { nodeId: 'nsu=urn:ng:a4:physical-device;s=First' },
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
            name: 'Set independent native scalars',
            command: 'set-scalars',
            inputs: [
              {
                name: 'Value',
                key: 'value',
                required: true,
                defaultValue: null,
                dataType: 5,
                transformDataType: 10,
                transformScale: 2,
                transformNegate: false,
                driverConfig: {
                  nodeId: 'nsu=urn:ng:a4:physical-device;s=First',
                },
              },
            ],
          }),
        );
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
      if (mode === 'malformedAckResults') {
        await expect
          .poll(
            () =>
              records().some(
                (record) =>
                  record.event === 'publishAcknowledgements' &&
                  record.expectedResultCount > 0 &&
                  record.results.length === 0,
              ),
            { timeout: 20_000 },
          )
          .toBe(true);
        await expect
          .poll(
            async () => {
              const detail = await api(
                request,
                gateway,
                token,
                'GET',
                `/channel/detail/${channel.id}`,
              );
              return detail.connection_state?.phase;
            },
            { timeout: 20_000 },
          )
          .toBe('Failed');

        const failed = await api(
          request,
          gateway,
          token,
          'GET',
          `/channel/detail/${channel.id}`,
        );
        expect(failed.connection_state.last_failure.summary).toContain(
          'BadUnexpectedError',
        );

        const snapshots: Array<{
          telemetry: Record<string, { freshness: string; value: unknown }>;
        }> = [];
        page.on('websocket', (socket) =>
          socket.on('framereceived', (frame) => {
            const payload =
              typeof frame.payload === 'string'
                ? frame.payload
                : frame.payload.toString();
            const batch = JSON.parse(payload) as { messages?: WsMonitorView[] };
            for (const message of batch.messages ?? []) {
              if (message.type !== 'fragment') continue;
              if (snapshots.length >= 128)
                throw new Error('Monitor failure evidence bound exceeded');
              const telemetry = { ...snapshots.at(-1)?.telemetry };
              if (
                message.header.transfer.kind === 'snapshot' &&
                message.header.part === 0
              )
                for (const key of Object.keys(telemetry))
                  Reflect.deleteProperty(telemetry, key);
              for (const change of message.changes) {
                if (change.scope !== 'telemetry') continue;
                if (change.op === 'upsert')
                  telemetry[change.sample.point_key] = change.sample;
                else Reflect.deleteProperty(telemetry, change.point_key);
              }
              if (message.boundary !== 'last')
                throw new Error('Tiny OPC UA fixture unexpectedly split');
              snapshots.push({ telemetry });
            }
          }),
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
          .getByText(`opcua-${mode}`, { exact: true })
          .click();
        await page.getByRole('combobox').nth(1).press('ArrowDown');
        await page
          .locator('.ant-select-dropdown:visible')
          .getByText('Independent OPC UA memory', { exact: true })
          .click();
        await page.getByRole('combobox').nth(1).press('Escape');
        await expect
          .poll(() => snapshots.at(-1)?.telemetry.first?.freshness)
          .toBe('stale');
        expect(snapshots.at(-1)?.telemetry.first?.value).toBe(7);
        expect(
          Object.values(snapshots.at(-1)?.telemetry ?? {}).every(
            (point) => point.freshness !== 'current',
          ),
        ).toBe(true);
        await writeFile(
          testInfo.outputPath('malformed-ack-retired-snapshots.json'),
          JSON.stringify(snapshots, null, 2),
        );
        expect(errors).toEqual([]);
        return;
      }
      if (mode === 'healthy' || mode === 'polling') {
        const connected = async () => {
          const detail = await api(
            request,
            gateway,
            token,
            'GET',
            `/channel/detail/${channel.id}`,
          );
          return detail.connection_state?.phase;
        };
        await expect.poll(connected, { timeout: 20_000 }).toBe('Connected');
        await page.goto(`${gateway.origin}/#/auth/login`);
        await page
          .getByPlaceholder('请输入用户名', { exact: true })
          .fill('system_admin');
        await page.getByPlaceholder('密码', { exact: true }).fill(password);
        await page.getByRole('button', { name: 'login', exact: true }).click();
        await expect(page).toHaveURL(/\/home/);
        const monitor = async () => {
          await page.goto(`${gateway.origin}/#/maintenance/monitor`);
          await page.getByRole('combobox').nth(0).press('ArrowDown');
          await page
            .locator('.ant-select-dropdown:visible')
            .getByText(`opcua-${mode}`, { exact: true })
            .click();
          await page.getByRole('combobox').nth(1).press('ArrowDown');
          await page
            .locator('.ant-select-dropdown:visible')
            .getByText('Independent OPC UA memory', { exact: true })
            .click();
          await page.getByRole('combobox').nth(1).press('Escape');
        };
        const valueCell = (key: string) =>
          page
            .locator('tr')
            .filter({ has: page.getByText(key, { exact: true }) })
            .locator('td')
            .nth(2);
        await monitor();
        await expect(valueCell('first')).toHaveText('14');
        await expect(valueCell('alias')).toHaveText('21');
        await expect(valueCell('second')).toHaveText('7');
        await expect(valueCell('exact')).toHaveText('9007199254740993');
        await expect(valueCell('unsigned')).toHaveText('18446744073709551615');
        await expect(valueCell('extended')).toHaveText(
          '170141183460469231731687303715884105727',
        );
        const authorityId = randomUUID();
        const authority = await api(
          request,
          gateway,
          token,
          'POST',
          '/control/authorities',
          { authorityId, label: 'Independent OPC UA software memory' },
        );
        await api(
          request,
          gateway,
          token,
          'POST',
          `/control/authorities/${authorityId}/verify`,
          {
            expectedRevision: authority.revision,
            reason: 'Owned software memory has no physical outputs',
            evidence: { endpoint: port, library: 'FreeOpcUa 1.1.5' },
          },
        );
        const detail = await api(
          request,
          gateway,
          token,
          'GET',
          `/channel/detail/${channel.id}`,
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
            reason: 'Bind independent OPC UA memory',
            routeSnapshot: detail.driver_config,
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
            reason: 'Verify the owned software endpoint',
            evidence: { port },
          },
        );
        const points = await api(request, gateway, token, 'GET', '/point/list');
        const first = points.find(
          (point: { key: string }) => point.key === 'first',
        );
        const [action] = await api(
          request,
          gateway,
          token,
          'GET',
          `/action/by-device/${device.id}`,
        );
        const expected = {
          expected_channel_id: channel.id,
          expected_device_id: device.id,
          expected_configuration_revision:
            detail.configuration.applied_revision,
          timeout_ms: 2000,
        };
        const controls: unknown[] = [];
        const completed = async (
          receipt: { operation_id: string },
          state = 'serviceAccepted',
        ) => {
          await expect
            .poll(async () => {
              const operation = await api(
                request,
                gateway,
                token,
                'GET',
                `/control/operations/${receipt.operation_id}`,
              );
              return {
                state: operation.operation.state,
                recorded: operation.events.some(
                  (event: { completion_fingerprint?: null | string }) =>
                    typeof event.completion_fingerprint === 'string',
                ),
              };
            })
            .toEqual({ state, recorded: true });
          const result = await api(
            request,
            gateway,
            token,
            'GET',
            `/control/operations/${receipt.operation_id}`,
          );
          controls.push(result);
          return result;
        };
        const draft = await api(
          request,
          gateway,
          token,
          'POST',
          '/commissioning/drafts',
          {
            request_id: randomUUID(),
            protocol: 'opcua',
            channel_id: channel.id,
            device_id: device.id,
            devices: [
              {
                local_ref: 'observed',
                device_id: device.id,
                name: device.device_name,
                device_type: device.device_type,
                driver_config: {},
              },
            ],
          },
        );
        const commissioning = `/commissioning/drafts/${draft.draft_id}`;
        const peerEvents = (event: string) =>
          records().filter((r) => r.event === event).length;
        const prior = [
          peerEvents('browse'),
          peerEvents('createItems'),
          peerEvents('ready'),
        ];
        const task = await api(
          request,
          gateway,
          token,
          'POST',
          `${commissioning}/tasks`,
          {
            expected_draft_rev: '1',
            mode: 'observe',
            duration_secs: 30,
          },
        );
        const taskUrl = `/commissioning/tasks/${task.task_id}`;
        const progress = () => api(request, gateway, token, 'GET', taskUrl);
        await expect
          .poll(progress)
          .toMatchObject({ phase: 'observing', gaps: 0 });
        const exact = points.find(
          (point: { key: string }) => point.key === 'exact',
        );
        await completed(
          await api(request, gateway, token, 'POST', '/control/operations', {
            operation: 'point_write',
            ...expected,
            target_id: exact.id,
            input: '9223372036854775807',
            idempotency_key: randomUUID(),
          }),
        );
        await expect(valueCell('exact')).toHaveText('9223372036854775807');
        await completed(
          await api(request, gateway, token, 'POST', '/control/operations', {
            operation: 'point_write',
            ...expected,
            target_id: first.id,
            input: 28,
            idempotency_key: randomUUID(),
          }),
        );
        await expect(valueCell('first')).toHaveText('28');
        await expect(valueCell('alias')).toHaveText('42');
        const second = points.find(
          (point: { key: string }) => point.key === 'second',
        );
        await completed(
          await api(request, gateway, token, 'POST', '/control/operations', {
            operation: 'point_write',
            ...expected,
            target_id: second.id,
            input: 12,
            idempotency_key: randomUUID(),
          }),
          'protocolRejected',
        );
        await expect(valueCell('second')).toHaveText('7');
        const original = await completed(
          await api(request, gateway, token, 'POST', '/control/operations', {
            operation: 'action',
            target_id: action.id,
            ...expected,
            input: { value: 36 },
            idempotency_key: randomUUID(),
          }),
        );
        await expect(valueCell('first')).toHaveText('36');
        await expect(valueCell('alias')).toHaveText('54');
        await expect
          .poll(progress)
          .toMatchObject({ entries: mode === 'healthy' ? 3 : 6, gaps: 0 });
        await api(request, gateway, token, 'POST', `${taskUrl}/stop`);
        await expect
          .poll(progress)
          .toMatchObject({ phase: 'completed', draft_rev: '2', gaps: 0 });
        const stopped = await progress();
        const frozen = await api(
          request,
          gateway,
          token,
          'GET',
          `${commissioning}/entries?draft_rev=2&source_id=${stopped.source_id}`,
        );
        const row = (key: string) =>
          frozen.entries.find((e: { key: string }) => e.key === key);
        expect(row('first')).toMatchObject({
          native_id: 'nsu=urn:ng:a4:physical-device;s=First',
          sample: { value: 36 },
          writable: false,
          configuration: {
            installedDeviceId: device.id,
            installedPointId: first.id,
          },
        });
        expect(row('alias')).toMatchObject({
          native_id: 'nsu=urn:ng:a4:physical-device;s=First',
          sample: { value: 54 },
          writable: false,
        });
        expect(row('exact').sample.value).toBe('9223372036854775807');
        expect([
          peerEvents('browse'),
          peerEvents('createItems'),
          peerEvents('ready'),
        ]).toEqual(prior);
        expect(row('first').configuration).not.toHaveProperty('sampling');
        if (mode === 'polling') {
          expect(row('first').sample.acquisition).toEqual({
            kind: 'opcua_read',
          });
        } else {
          expect(row('first').sample.acquisition).toEqual({
            kind: 'opcua_subscription',
            requested_sampling_ms: 75,
            requested_publishing_ms: 250,
            requested_queue_size: 4,
            revised_sampling_ms: 250,
            revised_publishing_ms: 250,
            revised_queue_size: 4,
            discard_oldest: true,
          });
          expect(peerEvents('readValues')).toBe(0);
        }
        if (mode === 'healthy') {
          const created = records().filter(
            (record) => record.event === 'createItems',
          ).length;
          const originalWrites = writes();
          peer.kill('SIGUSR2');
          await expect
            .poll(
              () =>
                records().filter((record) => record.event === 'createItems')
                  .length,
              { timeout: 20_000 },
            )
            .toBeGreaterThan(created);
          await expect.poll(connected, { timeout: 20_000 }).toBe('Connected');
          await monitor();
          await expect(valueCell('first')).toHaveText('36');
          await expect(valueCell('alias')).toHaveText('54');
          expect(writes()).toBe(originalWrites);
        }
        const writesBeforeReindex = writes();
        peer.kill('SIGUSR1');
        await expect
          .poll(() => output, { timeout: 20_000 })
          .toContain('"namespace": 3');
        await expect
          .poll(() => output, { timeout: 30_000 })
          .toContain('ns=3;s=First');
        await expect.poll(connected, { timeout: 30_000 }).toBe('Connected');
        await monitor();
        await expect(valueCell('first')).toHaveText('36');
        await expect(valueCell('alias')).toHaveText('54');
        expect(output).toContain('ns=3;s=First');
        expect(writes()).toBe(writesBeforeReindex);
        await gateway.restart();
        await expect.poll(connected, { timeout: 20_000 }).toBe('Connected');
        const restored = await api(
          request,
          gateway,
          token,
          'GET',
          `/control/operations/${original.operation.operation_id}`,
        );
        expect(restored.events).toEqual(original.events);
        expect(writes()).toBe(writesBeforeReindex);
        await completed(
          await api(request, gateway, token, 'POST', '/control/operations', {
            operation: 'point_write',
            ...expected,
            target_id: first.id,
            input: 40,
            idempotency_key: randomUUID(),
          }),
        );
        await monitor();
        await expect(valueCell('first')).toHaveText('40');
        await expect(valueCell('alias')).toHaveText('60');
        await completed(
          await api(request, gateway, token, 'POST', '/control/operations', {
            operation: 'action',
            target_id: action.id,
            ...expected,
            input: { value: 44 },
            idempotency_key: randomUUID(),
          }),
        );
        await expect(valueCell('first')).toHaveText('44');
        await expect(valueCell('alias')).toHaveText('66');
        await expect(valueCell('exact')).toHaveText('9223372036854775807');
        if (mode === 'polling') {
          const reads = records().filter(
            (record) => record.event === 'readValues',
          );
          expect(reads.length).toBeGreaterThan(0);
          for (const record of reads)
            expect(new Set(record.nodes).size).toBe(record.nodes.length);
        }
        const publishQueue = records().filter(
          (record) => record.event === 'publishQueue',
        );
        if (mode === 'healthy') {
          const acknowledged = records().filter(
            (record) =>
              record.event === 'publishAcknowledgements' &&
              record.expectedResultCount > 0,
          );
          expect(acknowledged.length).toBeGreaterThan(0);
          for (const acknowledgement of acknowledged)
            expect(acknowledgement.results).toHaveLength(
              acknowledgement.expectedResultCount,
            );
          expect(publishQueue.length).toBeGreaterThan(0);
          const sizes = publishQueue.map((record) => Number(record.queued));
          expect(Math.max(...sizes)).toBeGreaterThan(0);
          expect(Math.max(...sizes)).toBeLessThanOrEqual(2);
        } else {
          expect(publishQueue).toEqual([]);
        }
        await writeFile(
          testInfo.outputPath('publish-window-observations.json'),
          JSON.stringify(publishQueue, null, 2),
        );
        await writeFile(
          testInfo.outputPath('opcua-governed-controls.json'),
          JSON.stringify(controls, null, 2),
        );
        expect(errors).toEqual([]);
        await page.screenshot({
          path: testInfo.outputPath(
            'opcua-subscriptions-reindexed-and-restored.png',
          ),
          fullPage: true,
        });
        return;
      }
      const phases: string[] = [];
      await expect
        .poll(
          async () => {
            const detail = await api(
              request,
              gateway,
              token,
              'GET',
              `/channel/detail/${channel.id}`,
            );
            const phase = detail.connection_state?.phase;
            if (typeof phase === 'string') phases.push(phase);
            return detail.configuration?.state;
          },
          { timeout: 7000 },
        )
        .toBe('failed');
      expect(phases).not.toContain('Connected');
      const detail = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/detail/${channel.id}`,
      );
      expect(detail.connection_state?.phase).not.toBe('Connected');
      const failurePatterns = {
        capacity: /MaxMonitoredItems/,
        delayed: /deadline|Timeout|timed out/,
        rejected: /monitored item/,
        uncorrelated: /NamespaceArray read failed/,
      };
      expect(detail.configuration.last_error).toMatch(failurePatterns[mode]);
      await writeFile(
        testInfo.outputPath('subscription-initialization.json'),
        JSON.stringify({ phases, detail, peer: output }, null, 2),
      );
      if (mode === 'rejected') expect(output).toContain('2150891520');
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
        peer.kill('SIGTERM');
        const timer = new AbortController();
        try {
          const result = await Promise.race([
            exited,
            delay(10_000, undefined, { signal: timer.signal }).then(() => {
              peer.kill('SIGKILL');
              throw new Error('Independent OPC UA server did not stop');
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
