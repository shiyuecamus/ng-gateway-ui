import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import {
  api,
  initializeAdmin,
  installNativeArtifact,
  publishFixture,
  test,
} from './gateway';
import { startNativePeer } from './modbus-peer';

const modbus = process.env.NG_MODBUS_REFERENCE_PEER;

for (const broker of ['kafka', 'pulsar'] as const) {
  const kafka = broker === 'kafka';
  const owner = kafka
    ? process.env.NG_TIME_KAFKA_CONTAINER
    : process.env.NG_TIME_PULSAR_CONTAINER;
  const endpoint = kafka
    ? process.env.NG_TIME_KAFKA_BOOTSTRAP
    : process.env.NG_TIME_PULSAR_URL;
  test(`${broker} acknowledges a device RPC response without field I/O, then writes one register`, async ({
    gateway,
    request,
  }) => {
    test.skip(
      !modbus || !owner || !endpoint,
      'Independent broker and native libmodbus peer required',
    );
    if (!modbus || !owner || !endpoint)
      throw new Error('Missing isolated peer coordinates');
    const native = startNativePeer(modbus);
    const invoke = (args: string[], input?: string) =>
      execFileSync(
        'docker',
        ['exec', ...(input ? ['-i'] : []), owner, ...args],
        {
          encoding: 'utf8',
          input,
          timeout: 20_000,
          stdio: ['pipe', 'pipe', 'pipe'],
        },
      );
    const key = `ng-rpc-${randomUUID()}`;
    const topic = kafka ? key : `persistent://public/default/${key}`;
    const writes = () =>
      native
        .rows()
        .filter((row) => [5, 6, 15, 16].includes(Number(row.function)));
    const db = new DatabaseSync(
      resolve(gateway.directory, 'data/ng-gateway.db'),
      { readOnly: true },
    );
    try {
      db.exec('PRAGMA busy_timeout=5000');
      const port = await native.ready();
      const { token } = await initializeAdmin(request, gateway);
      const call = (method: string, route: string, body?: object) =>
        api(request, gateway, token, method, route, body);
      await installNativeArtifact(
        request,
        gateway,
        token,
        'driver',
        'ng_driver_modbus',
      );
      await installNativeArtifact(
        request,
        gateway,
        token,
        'plugin',
        `ng_plugin_${broker}`,
      );
      const [driver] = await call('GET', '/driver/list');
      const plugins = await call('GET', '/plugin/list');
      const plugin = plugins.find(
        (row: { pluginType: string }) => row.pluginType === broker,
      );
      expect(driver.driverType).toBe('modbus');
      expect(plugin.pluginType).toBe(broker);
      await publishFixture(request, gateway, token, 'POST', '/channel', {
        name: key,
        driver_id: driver.id,
        status: 1,
        collection_type: 1,
        report_type: 0,
        period: 500,
        connection_policy: {
          connect_timeout_ms: '1000',
          read_timeout_ms: '1000',
          write_timeout_ms: '1000',
        },
        driver_config: {
          connection: { kind: 'tcp', host: '127.0.0.1', port },
          byteOrder: 0,
          wordOrder: 0,
        },
      });
      const [channel] = await call('GET', '/channel/list');
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: key,
        device_type: 'modbus',
        driver_config: { slaveId: 1 },
      });
      const [device] = await call('GET', `/channel/${channel.id}/sub-devices`);
      await publishFixture(request, gateway, token, 'POST', '/point', {
        device_id: device.id,
        name: 'Register',
        key: 'r11',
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
        driver_config: { address: 11, functionCode: 3, quantity: 1 },
      });
      const [point] = await call('GET', '/point/list');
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
      const authorityId = randomUUID();
      const physical = { host: '127.0.0.1', port, unitId: 1, register: 11 };
      const authority = await call('POST', '/control/authorities', {
        authorityId,
        label: 'Isolated Modbus test register',
      });
      await call('POST', `/control/authorities/${authorityId}/verify`, {
        expectedRevision: authority.revision,
        reason: 'Owned peer',
        evidence: physical,
      });
      const route = await call('PUT', `/control/routes/${device.id}`, {
        authorityId,
        channelId: channel.id,
        expectedRevision: null,
        reason: 'Owned peer',
        routeSnapshot: physical,
      });
      await call('POST', `/control/routes/${device.id}/verify`, {
        expectedRevision: route.revision,
        reason: 'Owned register',
        evidence: physical,
      });
      if (kafka)
        invoke([
          '/opt/kafka/bin/kafka-topics.sh',
          '--bootstrap-server',
          'localhost:9092',
          '--create',
          '--partitions',
          '1',
          '--replication-factor',
          '1',
          '--topic',
          topic,
        ]);
      else invoke(['/pulsar/bin/pulsar-admin', 'topics', 'create', topic]);
      const downlink = {
        enabled: true,
        topic,
        payload: { mode: 'envelope_json' },
        ackPolicy: 'on_success',
        failurePolicy: 'error',
      };
      await call('POST', '/northward-app', {
        name: key,
        pluginId: plugin.id,
        config: {
          connection: kafka
            ? { bootstrapServers: endpoint }
            : { serviceUrl: endpoint },
          downlink: {
            enabled: true,
            writePoint: downlink,
            rpcResponseReceived: downlink,
          },
        },
        retryPolicy: {},
        queuePolicy: {
          latestCapacity: 64,
          latestMaxBytes: 1_048_576,
          deliveryMaxInFlight: 2,
          deliveryMaxPayloadBytes: 16_384,
          deliveryTimeoutMs: 5000,
          deliveryRetryMs: 100,
          replyMaxInFlight: 1,
        },
      });
      const [app] = await call('GET', '/northward-app/list');
      await call('POST', '/northward-sub', {
        app_id: app.id,
        all_devices: false,
        device_ids: [device.id],
        priority: 0,
      });
      const subject = {
        channel_id: channel.id,
        device_id: device.id,
        operation: 'point_write',
        target_id: point.id,
      };
      const exposure = await call(
        'GET',
        `/commissioning/control-access?channel_id=${channel.id}&device_id=${device.id}&operation=point_write&target_id=${point.id}`,
      );
      expect(exposure.applications).toMatchObject([
        { id: app.id, granted: false },
      ]);
      await call('PUT', '/commissioning/control-access', {
        ...subject,
        expected_digest: exposure.digest,
        applications: [app.id],
        reason: 'Grant only the isolated reference register',
      });
      const group = `ng-gateway-plugin-${app.id}`;
      const status = () =>
        kafka
          ? invoke([
              '/opt/kafka/bin/kafka-consumer-groups.sh',
              '--bootstrap-server',
              'localhost:9092',
              '--group',
              group,
              '--describe',
            ])
          : invoke(['/pulsar/bin/pulsar-admin', 'topics', 'stats', topic]);
      const consumed = (expected: number) => {
        const raw = status();
        if (kafka) {
          return raw
            .trim()
            .split('\n')
            .some((line) => {
              const [g, t, p, offset, end, lag, member] = line
                .trim()
                .split(/\s+/);
              return (
                g === group &&
                t === topic &&
                p === '0' &&
                member !== '-' &&
                (expected === 0
                  ? end === '0'
                  : offset === String(expected) &&
                    end === offset &&
                    lag === '0')
              );
            });
        }
        const sub = JSON.parse(raw).subscriptions[group];
        return (
          !!sub &&
          sub.consumers.length === 1 &&
          sub.msgOutCounter >= expected &&
          sub.msgBacklog === 0 &&
          sub.unackedMessages === 0
        );
      };
      const publish = (kind: string, data: object) => {
        const payload = JSON.stringify({
          boot_contract: 'boot',
          event: { kind },
          payload: { data },
        });
        if (kafka)
          invoke(
            [
              '/opt/kafka/bin/kafka-console-producer.sh',
              '--bootstrap-server',
              'localhost:9092',
              '--topic',
              topic,
            ],
            `${payload}\n`,
          );
        else
          invoke(
            [
              '/pulsar/bin/pulsar-client',
              '--url',
              endpoint,
              'produce',
              topic,
              '--files',
              '/dev/stdin',
              '--num-produce',
              '1',
            ],
            payload,
          );
      };
      await expect.poll(() => consumed(0), { timeout: 45_000 }).toBe(true);
      const responseId = randomUUID();
      publish('rpc_response_received', {
        request_id: responseId,
        target_type: 'SUBDEVICE',
        result: { ok: true },
        timestamp: new Date().toISOString(),
      });
      await expect.poll(() => consumed(1), { timeout: 45_000 }).toBe(true);
      await expect
        .poll(async () => {
          const log = await readFile(
            resolve(gateway.directory, 'gateway.log'),
            'utf8',
          );
          return log
            .split('\n')
            .some(
              (line) =>
                line.includes(responseId) &&
                line.includes('RPC response received from northward app'),
            );
        })
        .toBe(true);
      const priorReads = native
        .rows()
        .filter((row) => row.function === 3).length;
      await expect
        .poll(() => native.rows().filter((row) => row.function === 3).length)
        .toBeGreaterThan(priorReads);
      expect(writes()).toHaveLength(0);
      const count = () =>
        db.prepare('SELECT count(*) AS n FROM control_operation').get()?.n;
      expect(count()).toBe(0);
      const idempotencyKey = randomUUID();
      publish('write_point', {
        requestId: randomUUID(),
        idempotencyKey,
        pointId: point.id,
        valueType: 4,
        value: 542,
        timestamp: new Date().toISOString(),
        timeoutMs: 8000,
      });
      await expect.poll(() => consumed(2), { timeout: 45_000 }).toBe(true);
      await expect
        .poll(
          () =>
            db
              .prepare(
                'SELECT state FROM control_operation WHERE idempotency_key=?',
              )
              .get(idempotencyKey)?.state,
          { timeout: 15_000 },
        )
        .toBe('serviceAccepted');
      expect(count()).toBe(1);
      await expect
        .poll(() =>
          writes().map(({ address, quantityOrValue }) => [
            address,
            quantityOrValue,
          ]),
        )
        .toEqual([[11, 542]]);
    } finally {
      db.close();
      await native.stop();
    }
  });
}
