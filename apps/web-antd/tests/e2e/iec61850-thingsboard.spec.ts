import type { ChildProcess } from 'node:child_process';

import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  copyFile,
  mkdir,
  readFile,
  realpath,
  writeFile,
} from 'node:fs/promises';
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
  publishFixture,
  test,
} from './gateway';
import { Mosquitto } from './mosquitto';
import { probeReference } from './reference-peer';

const peerBinary = process.env.NG_IEC61850_CONTROL_PEER_BIN;
const peerSource = process.env.NG_IEC61850_PEER_SOURCE;
const opcuaPython = process.env.NG_CONTROL_OPCUA_PYTHON;
const controlPeerTest =
  peerBinary && peerSource && opcuaPython
    ? test.extend({
        // Keep both native apps active while reserving one workbook export.
        runtimeStorageBytes: 128 * 1024 * 1024,
      })
    : test.skip;

const queuePolicy = {
  latestCapacity: 10_000,
  latestMaxBytes: 32 * 1024 * 1024,
  deliveryMaxInFlight: 16,
  deliveryMaxPayloadBytes: 256 * 1024,
  deliveryTimeoutMs: 30_000,
  deliveryRetryMs: 1000,
};

async function reservePort(): Promise<number> {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('No TCP port');
  listener.close();
  await once(listener, 'close');
  return address.port;
}

async function startPeer(port: number) {
  if (!peerBinary) throw new Error('Missing IEC control peer');
  const peer = spawn(peerBinary, ['server-effects', 'ed2', String(port)], {
    env: {},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  let output = '';
  const effects = () => output.split('\n').slice(1, -1);
  const timer = new AbortController();
  peer.stderr?.on('data', (bytes) => (stderr += String(bytes)));
  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        peer.stdout?.on('data', (bytes) => {
          output += String(bytes);
          if (output.length > 8192) {
            peer.kill('SIGTERM');
            reject(new Error('Oversized control effects'));
            return;
          }
          if (output.includes('READY\n')) resolve();
        });
        peer.once('exit', (code) =>
          reject(new Error(`Peer exited ${code}: ${stderr}`)),
        );
      }),
      delay(5000, undefined, { signal: timer.signal }).then(() => {
        throw new Error(`IEC control peer startup timed out: ${stderr}`);
      }),
    ]);
    return { peer, effects };
  } catch (error) {
    if (peer.exitCode === null && peer.signalCode === null)
      await stopPeer(peer);
    throw error;
  } finally {
    timer.abort();
  }
}

async function stopPeer(peer: ChildProcess): Promise<void> {
  if (peer.exitCode !== null || peer.signalCode !== null)
    throw new Error('Independent IEC peer exited before shutdown');
  const closed = once(peer, 'close');
  const timer = setTimeout(() => peer.kill('SIGKILL'), 5000);
  try {
    peer.kill('SIGTERM');
    const [code, signal] = await closed;
    expect({ code, signal }).toEqual({ code: 0, signal: null });
  } finally {
    clearTimeout(timer);
  }
}

async function probeAnonymousOpcUa(
  endpoint: string,
  namespaceUri: string,
  nodePath: string,
  mode: 'absent' | 'present' | 'ungranted' | 'write',
): Promise<void> {
  if (!opcuaPython) throw new Error('Missing independent FreeOpcUa client');
  const result = await probeReference(
    'opcua-control',
    opcuaPython,
    resolve(import.meta.dirname, 'fixtures/opcua_time_probe.py'),
    [endpoint, namespaceUri, nodePath, mode],
  );
  const facts = JSON.parse(result.stdout);
  expect(facts).toMatchObject({
    mode,
    namespace: namespaceUri,
    node: nodePath,
    writeResults: mode === 'write' ? [0] : [],
    valueMask: mode === 'write' ? 1 : null,
  });
  expect(facts.statuses).toHaveLength(4);
  // The independent probe reports the UInt32 values from OPC Foundation StatusCode.csv.
  const badNodeIdUnknown = 2_150_891_520;
  const badUserAccessDenied = 2_149_515_264;
  const hidden = mode === 'absent' || mode === 'ungranted';
  const status = hidden ? badNodeIdUnknown : badUserAccessDenied;
  expect(facts.statuses).toEqual(Array.from({ length: 4 }, () => status));
  expect(facts.browse).toEqual([
    'NG-Gateway',
    'tb-iec-loopback',
    'TB IEC IED',
    ...(hidden ? [] : ['trip']),
  ]);
}

test('ThingsBoard loaded plugin isolates App and process trust', async ({
  gateway,
  request,
}) => {
  const broker = new Mosquitto('device-rpc');
  const ca = broker.binding.ca;
  if (!ca) throw new Error('Missing independent broker trust anchor');
  const trustDirectory = resolve(gateway.directory, 'process-trust');
  await mkdir(trustDirectory, { mode: 0o700 });
  await copyFile(ca, resolve(trustDirectory, 'peer-ca.pem'));
  await gateway.restart({ file: ca, directory: trustDirectory });
  const { token } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'plugin',
    'ng_plugin_thingsboard',
  );
  const plugins = await api(request, gateway, token, 'GET', '/plugin/list');
  const plugin = plugins.find(
    (item: { pluginType: string }) => item.pluginType === 'thingsboard',
  );
  expect(plugin).toBeTruthy();

  const port = await broker.start();
  try {
    async function createApp(name: string, caPath?: string) {
      return request.post(`${gateway.origin}/api/northward-app`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Gateway-Contract': 'boot',
        },
        data: {
          pluginId: plugin.id,
          name,
          config: {
            connection: {
              mode: 'none',
              host: '127.0.0.1',
              port,
              client_id: name,
            },
            communication: {
              qos: 1,
              transport: {
                tls: true,
                server_name: 'ied.example.test',
                ca_path: caPath,
              },
            },
          },
          retryPolicy: {},
          queuePolicy,
        },
      });
    }
    const refused = await createApp('system-trust');
    expect(refused.status()).toBe(500);
    await expect
      .poll(() => broker.tlsRejections(), { timeout: 15_000 })
      .toBeGreaterThan(0);
    expect(await broker.connections()).toBe(0);
    const allowed = await createApp('app-trust', ca);
    expect(allowed.status(), await allowed.text()).toBe(200);
    const body = await allowed.json();
    expect(body.data).toBe(true);
    await expect.poll(() => broker.connections(), { timeout: 15_000 }).toBe(1);

    await broker.subscription('app-trust', 'v1/devices/me/rpc/request/+');
    expect(await broker.deviceRpc(61, 'get_status')).toMatchObject({
      state: 'Running',
      version: expect.any(String),
      metrics: { totalChannels: 0 },
    });

    expect(await broker.deviceRpc(62, 'status_not_registered')).toEqual({
      success: false,
      error: 'Command not found',
    });
    const installationCa = 'process-trust/peer-ca.pem';
    expect(await gateway.workingDirectory()).toBe(gateway.launchDirectory);
    const relative = await createApp('installation-app-trust', installationCa);
    expect(relative.status(), await relative.text()).toBe(200);
    await expect.poll(() => broker.connections(), { timeout: 15_000 }).toBe(2);
    const apps = await api(
      request,
      gateway,
      token,
      'GET',
      '/northward-app/list',
    );
    const installed = apps.find(
      (entry: { name: string }) => entry.name === 'installation-app-trust',
    );
    expect(installed.config.communication.transport.ca_path).toBe(
      installationCa,
    );
  } finally {
    await broker.stop();
  }
});

controlPeerTest(
  'ThingsBoard point RPC reaches IEC CO once per business intent',
  async ({ gateway, request }) => {
    test.setTimeout(360_000);
    if (!peerSource) throw new Error('Missing fixed IEC peer checkout');
    expect(
      execFileSync('git', ['-C', peerSource, 'rev-parse', 'HEAD'], {
        encoding: 'utf8',
      }).trim(),
    ).toBe('a13961110b8238d2d8ea577c1fb7592ba3017ad8');
    const broker = new Mosquitto('gateway-rpc');
    const brokerPort = await broker.start();
    const peerPort = await reservePort();
    const { peer, effects } = await startPeer(peerPort);
    const applied = 'SPCSO4 applied 1 1';
    const denied = 'SPCSO4 rejected 0 1';
    try {
      const { token } = await initializeAdmin(request, gateway);
      await installNativeArtifact(
        request,
        gateway,
        token,
        'driver',
        'ng_driver_iec61850',
      );
      await installNativeArtifact(
        request,
        gateway,
        token,
        'plugin',
        'ng_plugin_thingsboard',
      );
      await installNativeArtifact(
        request,
        gateway,
        token,
        'plugin',
        'ng_plugin_opcua_server',
      );
      const drivers = await api(request, gateway, token, 'GET', '/driver/list');
      const driver = drivers.find(
        (item: { driverType: string }) => item.driverType === 'iec61850',
      );
      const plugins = await api(request, gateway, token, 'GET', '/plugin/list');
      const plugin = plugins.find(
        (item: { pluginType: string }) => item.pluginType === 'thingsboard',
      );
      const opcuaPlugin = plugins.find(
        (item: { pluginType: string }) => item.pluginType === 'opcua-server',
      );
      expect(driver).toBeTruthy();
      expect(plugin).toBeTruthy();
      expect(opcuaPlugin).toBeTruthy();
      expect(
        await publishFixture(
          request,
          gateway,
          token,
          'POST',
          '/channel',
          channelCreateRequest({
            name: 'tb-iec-loopback',
            driverId: driver.id,
            collectionType: 1,
            period: 500,
            reportType: 0,
            connectionPolicy: {
              connectTimeoutMs: 5000,
              readTimeoutMs: 1000,
              writeTimeoutMs: 1000,
            },
            driverConfig: {
              protocol: 'mms',
              transport: { kind: 'tcp', host: '127.0.0.1', port: peerPort },
              association: {
                callingTransport: '0001',
                calledTransport: '0001',
                callingSession: '0001',
                calledSession: '0001',
                callingPresentation: '00000001',
                calledPresentation: '00000001',
              },
            },
          }),
        ),
      ).toHaveProperty('change_id');
      const channels = await api(
        request,
        gateway,
        token,
        'GET',
        '/channel/list',
      );
      const channel = channels.find(
        (item: { name: string }) => item.name === 'tb-iec-loopback',
      );
      expect(channel).toBeTruthy();
      expect(
        await publishFixture(request, gateway, token, 'POST', '/device', {
          channel_id: channel.id,
          device_name: 'TB IEC IED',
          device_type: 'independent-peer',
          driver_config: { logicalDevice: 'simpleIOGenericIO' },
        }),
      ).toHaveProperty('change_id');
      const devices = await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/${channel.id}/sub-devices`,
      );
      const device = devices.find(
        (item: { device_name: string }) => item.device_name === 'TB IEC IED',
      );
      expect(device).toBeTruthy();
      expect(
        await publishFixture(request, gateway, token, 'POST', '/point', {
          device_id: device.id,
          name: 'Enhanced control',
          key: 'trip',
          type: 0,
          data_type: 0,
          access_mode: 1,
          unit: null,
          min_value: null,
          max_value: null,
          transform_data_type: null,
          transform_scale: null,
          transform_offset: null,
          transform_negate: false,
          driver_config: {
            kind: 'control',
            configuration: {
              objectReference: 'simpleIOGenericIO/GGIO1.SPCSO4',
              expectedControlModel: 4,
              originCategory: 3,
              originIdentifierHex: '6e672d67617465776179',
              synchronismCheck: false,
              interlockingCheck: false,
              test: false,
              sboClass: 'operateOnce',
              selectionTimeoutMs: 2000,
              terminationTimeoutMs: 5000,
            },
          },
        }),
      ).toHaveProperty('change_id');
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
            return (
              detail.configuration?.state === 'active' &&
              detail.configuration?.desired_revision ===
                detail.configuration?.applied_revision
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
          label: 'Fixed ThingsBoard IEC peer',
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
          reason: 'Fixed-commit control peer verified',
          evidence: { peerPort },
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
          reason: 'Bind exact IEC control object',
          routeSnapshot: { peerPort },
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
          reason: 'SBOw control verified online',
          evidence: { object: 'GGIO1.SPCSO4' },
        },
      );
      expect(
        await api(request, gateway, token, 'POST', '/northward-app', {
          pluginId: plugin.id,
          name: 'tb-iec-app',
          description: 'Fixed MQTT control peer',
          config: {
            connection: {
              mode: 'none',
              host: '127.0.0.1',
              port: brokerPort,
              client_id: 'tb-iec-e2e',
            },
            communication: { qos: 1 },
          },
          retryPolicy: {},
          queuePolicy,
        }),
      ).toBe(true);
      const apps = await api(
        request,
        gateway,
        token,
        'GET',
        '/northward-app/list',
      );
      const app = apps.find(
        (item: { name: string }) => item.name === 'tb-iec-app',
      );
      expect(app).toBeTruthy();
      expect(
        await api(request, gateway, token, 'POST', '/northward-sub', {
          app_id: app.id,
          all_devices: true,
          device_ids: null,
          priority: 0,
        }),
      ).toBe(true);
      await broker.subscription('tb-iec-e2e', 'v1/gateway/rpc');

      const issued = new Map<string, string>();
      async function invoke(
        id: number,
        businessKey: string,
        value: 1 | 'true' | boolean,
        device = 'TB IEC IED',
      ) {
        const issuedAt = issued.get(businessKey) ?? new Date().toISOString();
        issued.set(businessKey, issuedAt);
        return broker.gatewayRpc(id, device, {
          idempotencyKey: businessKey,
          issuedAt,
          pointKey: 'trip',
          value,
        });
      }

      const points = await api(request, gateway, token, 'GET', '/point/list');
      const trip = points.find((p: { key: string }) => p.key === 'trip');
      const inspectAccess = () =>
        api(
          request,
          gateway,
          token,
          'GET',
          `/commissioning/control-access?channel_id=${channel.id}&device_id=${device.id}&operation=point_write&target_id=${trip.id}`,
        );
      const grant = async (applications: number[]) => {
        const exposure = await inspectAccess();
        return api(
          request,
          gateway,
          token,
          'PUT',
          '/commissioning/control-access',
          {
            channel_id: channel.id,
            device_id: device.id,
            operation: 'point_write',
            target_id: trip.id,
            expected_digest: exposure.digest,
            applications: applications.toSorted((a, b) => a - b),
            reason: 'Owned IEC control fixture only',
          },
        );
      };
      const deniedBeforeGrant = randomUUID();
      const ungranted = await invoke(10, deniedBeforeGrant, true);
      expect(ungranted.data.accepted).toBe(false);
      expect(effects()).toHaveLength(0);
      await grant([app.id]);
      // A new RPC correlation after a grant cannot turn an earlier denial into a command.
      for (const [id, key, value] of [
        [16, deniedBeforeGrant, true],
        [17, randomUUID(), 'true'],
        [18, randomUUID(), 1],
      ] as const) {
        const refused = await invoke(id, key, value);
        expect(refused.data.accepted).toBe(false);
        expect(refused.data.operation).toBeUndefined();
      }
      expect(effects()).toHaveLength(0);
      const businessKey = randomUUID();
      const first = await invoke(11, businessKey, true);
      expect(first.data.accepted).toBe(true);
      const operationId = first.data.operation?.operationId;
      expect(operationId).toBeTruthy();
      expect(Object.keys(first.data.operation ?? {}).toSorted()).toEqual([
        'operationId',
        'state',
      ]);
      await expect
        .poll(
          async () => {
            const detail = await api(
              request,
              gateway,
              token,
              'GET',
              `/control/operations/${operationId}`,
            );
            return detail.operation.state;
          },
          { timeout: 10_000 },
        )
        .toBe('protocolSucceeded');
      await expect.poll(effects).toEqual([applied]);
      const replay = await invoke(12, businessKey, true);
      expect(replay.data.accepted).toBe(true);
      expect(replay.data.operation?.operationId).toBe(operationId);
      expect(replay.data.operation?.state).toBe('protocolSucceeded');
      const conflict = await invoke(13, businessKey, false);
      expect(conflict.data.accepted).toBe(false);
      const history = await api(
        request,
        gateway,
        token,
        'GET',
        `/control/operations/${operationId}`,
      );
      expect(history.operation.configuration_revision).toBe(
        active.configuration.applied_revision,
      );
      expect(
        history.events.filter(
          (event: { state: string }) => event.state === 'dispatching',
        ),
      ).toHaveLength(2);
      expect(effects()).toEqual([applied]);
      const rejected = await invoke(14, randomUUID(), false);
      expect(rejected.data.accepted).toBe(true);
      const rejectedId = rejected.data.operation?.operationId;
      await expect
        .poll(
          async () => {
            const detail = await api(
              request,
              gateway,
              token,
              'GET',
              `/control/operations/${rejectedId}`,
            );
            return detail.operation.state;
          },
          { timeout: 10_000 },
        )
        .toBe('protocolRejected');
      const wrongDevice = await invoke(15, randomUUID(), true, 'Unknown IED');
      expect(wrongDevice.data.accepted).toBe(false);
      const operations = await api(
        request,
        gateway,
        token,
        'GET',
        '/control/operations?audience=all',
      );
      expect(operations.items).toHaveLength(2);

      await expect.poll(effects).toEqual([applied, denied]);
      const opcuaPort = await reservePort();
      expect(
        await api(request, gateway, token, 'POST', '/northward-app', {
          pluginId: opcuaPlugin.id,
          name: 'scoped-iec-opcua',
          description: 'Control-only OPC UA node scope',
          config: {
            bind_addr: `127.0.0.1:${opcuaPort}`,
            advertised_endpoints: [`opc.tcp://127.0.0.1:${opcuaPort}/`],
            application_uri: 'urn:ng:iec:control-server',
            product_uri: 'urn:ng:iec:product',
            namespace_uri: 'urn:ng:iec:points',
            trusted_client_certs: [],
            allow_no_security_endpoint: true,
            drop_policy: 'discard_oldest',
          },
          retryPolicy: {},
          queuePolicy,
        }),
      ).toBe(true);
      const runningApps = await api(
        request,
        gateway,
        token,
        'GET',
        '/northward-app/list',
      );
      const opcuaApp = runningApps.find(
        (item: { name: string }) => item.name === 'scoped-iec-opcua',
      );
      expect(opcuaApp).toBeTruthy();
      await expect
        .poll(
          async () => {
            const current = await api(
              request,
              gateway,
              token,
              'GET',
              '/northward-app/list',
            );
            return current.find(
              (item: { id: number }) => item.id === opcuaApp.id,
            )?.connection_state?.phase;
          },
          { timeout: 15_000 },
        )
        .toBe('Connected');
      expect(
        await api(request, gateway, token, 'POST', '/northward-sub', {
          app_id: opcuaApp.id,
          all_devices: false,
          device_ids: [device.id],
          priority: 0,
        }),
      ).toBe(true);

      async function exportedNodes(): Promise<string> {
        const response = await request.get(
          `${gateway.origin}/api/northward-app/${opcuaApp.id}/opcua-server/export-points.xlsx`,
          {
            headers: {
              'X-Gateway-Contract': 'boot',
              Authorization: `Bearer ${token}`,
            },
          },
        );
        expect(response.status()).toBe(200);
        const workbook = await response.body();
        const reader = process.env.NG_GATEWAY_VERIFICATION_PEER;
        const expected = process.env.NG_GATEWAY_VERIFICATION_PEER_SHA256;
        if (
          !reader ||
          !reader.startsWith('/') ||
          (await realpath(reader)) !== reader ||
          !expected ||
          createHash('sha256')
            .update(await readFile(reader))
            .digest('hex') !== expected
        )
          throw new Error('Missing or substituted workbook reader');
        return execFileSync(reader, ['exported-nodes'], {
          input: workbook,
          maxBuffer: 8 * 1024 * 1024,
          timeout: 10_000,
          env: {},
        }).toString();
      }

      const nodePath = 'tb-iec-loopback/TB IEC IED/trip';
      await grant([app.id, opcuaApp.id]);
      await expect
        .poll(
          async () => {
            const nodes = await exportedNodes();
            return nodes.includes(nodePath);
          },
          { timeout: 15_000 },
        )
        .toBe(true);
      await probeAnonymousOpcUa(
        `opc.tcp://127.0.0.1:${opcuaPort}/`,
        'urn:ng:iec:points',
        nodePath,
        'write',
      );
      const afterUaWrite = await api(
        request,
        gateway,
        token,
        'GET',
        '/control/operations?audience=all',
      );
      const confirmed = afterUaWrite.items.filter(
        (operation: { principal: string; state: string }) =>
          operation.principal === `app:${opcuaApp.id}` &&
          operation.state === 'protocolSucceeded',
      );
      expect(confirmed).toHaveLength(1);
      expect(afterUaWrite.items).toHaveLength(3);
      await expect.poll(effects).toEqual([applied, denied, applied]);
      const subscriptions = await api(
        request,
        gateway,
        token,
        'GET',
        '/northward-sub/list',
      );
      const opcuaSub = subscriptions.find(
        (item: { appId: number }) => item.appId === opcuaApp.id,
      );
      expect(opcuaSub).toBeTruthy();
      expect(
        await api(
          request,
          gateway,
          token,
          'DELETE',
          `/northward-sub/${opcuaSub.id}`,
        ),
      ).toBe(true);
      await expect
        .poll(
          async () => {
            const nodes = await exportedNodes();
            return nodes.includes(nodePath);
          },
          { timeout: 15_000 },
        )
        .toBe(false);
      await probeAnonymousOpcUa(
        `opc.tcp://127.0.0.1:${opcuaPort}/`,
        'urn:ng:iec:points',
        nodePath,
        'absent',
      );
      expect(
        await api(request, gateway, token, 'POST', '/northward-sub', {
          app_id: opcuaApp.id,
          all_devices: false,
          device_ids: [device.id],
          priority: 0,
        }),
      ).toBe(true);
      // Recreating a data subscription never restores the old write grant.
      const reattached = await inspectAccess();
      expect(reattached.applications).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: app.id, granted: true }),
          expect.objectContaining({ id: opcuaApp.id, granted: false }),
        ]),
      );
      const restricted = await exportedNodes();
      expect(restricted).not.toContain(nodePath);
      await probeAnonymousOpcUa(
        `opc.tcp://127.0.0.1:${opcuaPort}/`,
        'urn:ng:iec:points',
        nodePath,
        'ungranted',
      );
      expect(effects()).toEqual([applied, denied, applied]);
      await grant([app.id, opcuaApp.id]);
      await expect
        .poll(
          async () => {
            const nodes = await exportedNodes();
            return nodes.includes(nodePath);
          },
          { timeout: 15_000 },
        )
        .toBe(true);
      await probeAnonymousOpcUa(
        `opc.tcp://127.0.0.1:${opcuaPort}/`,
        'urn:ng:iec:points',
        nodePath,
        'present',
      );
      const finalOperations = await api(
        request,
        gateway,
        token,
        'GET',
        '/control/operations?audience=all',
      );
      expect(finalOperations.items).toHaveLength(3);
      expect(effects()).toEqual([applied, denied, applied]);
      const directory = process.env.NG_GATEWAY_MQTT_OBSERVATIONS;
      if (!directory) throw new Error('Missing controls receipt directory');
      await writeFile(
        resolve(directory, 'control-effects.json'),
        JSON.stringify({
          effects: effects(),
          rpcOperation: operationId,
          rejectedOperation: rejectedId,
          opcuaOperation: confirmed[0].operation_id,
          replayOperation: replay.data.operation?.operationId,
          operations: finalOperations.items.map(
            (item: { operation_id: string; state: string }) => ({
              id: item.operation_id,
              state: item.state,
            }),
          ),
        }),
        { flag: 'wx', mode: 0o600 },
      );
    } finally {
      try {
        await stopPeer(peer);
      } finally {
        await broker.stop();
      }
    }
  },
);
