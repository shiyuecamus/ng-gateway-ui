import { Buffer } from 'node:buffer';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import { BrokerTimePeers } from './broker-time-peer';
import {
  addDevice,
  confirmPopover,
  enterWorkspace,
  selectOption,
} from './commissioning-workspace';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  publishFixture,
  test,
} from './gateway';
import { Mosquitto } from './mosquitto';
import { probeReference, startReference } from './reference-peer';

async function startBench(
  mode:
    | 'commissioning'
    | 'commissioningCA'
    | 'commissioningChannel'
    | 'commissioningSecure'
    | 'commissioningTyped'
    | 'commissioningUi',
  extra: string[] = [],
) {
  const python = process.env.NG_A4_OPCUA_PYTHON;
  test.skip(!python, 'Requires the independent pinned asyncua service');
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string')
    throw new Error('no loopback port');
  const { port } = address;
  listener.close();
  await once(listener, 'close');
  const peer = startReference(
    'opcua-server',
    python,
    resolve(import.meta.dirname, 'fixtures/opcua_subscription_peer.py'),
    [String(port), mode, ...extra],
  );
  let output = '';
  let diagnostic = '';
  peer.stdout.on('data', (data: Buffer) => {
    if (output.length + data.length > 8 * 1024 * 1024)
      throw new Error('unexpected peer volume');
    output += data.toString();
  });
  peer.stderr.on('data', (data: Buffer) => {
    diagnostic = (diagnostic + data.toString()).slice(-8192);
  });
  const records = (event: string) =>
    output
      .trim()
      .split('\n')
      .filter((line) => line.startsWith('{') && line.endsWith('}'))
      .map((line) => JSON.parse(line))
      .filter((row) => row.event === event);
  const close = async () => {
    if (peer.exitCode === null && peer.signalCode === null) {
      const exited = once(peer, 'exit');
      peer.kill('SIGTERM');
      const timer = new AbortController();
      try {
        await Promise.race([
          exited,
          delay(10_000, undefined, { signal: timer.signal }).then(async () => {
            peer.kill('SIGKILL');
            await exited;
            throw new Error('peer did not retire');
          }),
        ]);
      } finally {
        timer.abort();
      }
    }
    await writeFile(test.info().outputPath('commissioning-peer.log'), output);
    expect(peer.exitCode, diagnostic).toBe(0);
  };
  return {
    port,
    records,
    diagnostic: () => diagnostic.slice(-1024),
    close,
    change: () => peer.kill('SIGUSR2'),
  };
}

test('OPC UA commissioning from an empty gateway binds a real server, two methods and production feedback', async ({
  gateway,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const { port, records, diagnostic, close } =
    await startBench('commissioning');
  try {
    await expect.poll(() => records('ready').length).toBe(1);
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_opcua',
    );
    const [driver] = await api(request, gateway, token, 'GET', '/driver/list');
    const endpoint = `127.0.0.1:${port}`;
    const url = `opc.tcp://${endpoint}/`;
    const driverConfig = {
      applicationName: 'Onboarding station',
      applicationUri: 'urn:ng:commissioning:client',
      url,
      auth: { kind: 'anonymous' },
      securityPolicy: 0,
      securityMode: 1,
      subscribeBatchSize: 4,
      sessionTimeout: 15_000,
      keepAliveInterval: 1500,
      maxPendingPublishRequests: 2,
    };
    const combined = Boolean(
      process.env.NG_COMMISSIONING_TOPIC_ID &&
      process.env.NG_COMMISSIONING_THINGSBOARD_PROFILE,
    );
    // The combined exercise reads the current UA DataValue before the next
    // scheduled update. The 250 ms scenario still tests later supersession.
    const acquisitionPeriod = combined ? 1000 : 250;
    const channel = channelCreateRequest({
      name: 'Commissioned pumps',
      driverId: driver.id,
      status: 0,
      collectionType: 1,
      period: acquisitionPeriod,
      reportType: 1,
      connectionPolicy: {
        connectTimeoutMs: 5000,
        readTimeoutMs: 3000,
        writeTimeoutMs: 3000,
      },
      driverConfig,
    });
    const northListener = createServer();
    northListener.listen(0, '127.0.0.1');
    await once(northListener, 'listening');
    const northAddress = northListener.address();
    if (!northAddress || typeof northAddress === 'string')
      throw new Error('no target port');
    northListener.close();
    await once(northListener, 'close');
    const bind = `127.0.0.1:${northAddress.port}`;
    const endpointUrl = `opc.tcp://${bind}/`;
    const northNamespace = 'urn:ng:commissioning:points';
    const reader = (id: number, sink: string, url: string) =>
      `\n[[general.commissioning.readers]]\nidentity="acceptance-${id}"\napp_id=${id}\nrevision=1\nsink="${sink}"\nendpoint="${url}"\nmax_bytes=262144\ntimeout_ms=9500\n`;
    const authorized = [reader(1, 'opcua', endpointUrl)];
    const platform = process.env.NG_COMMISSIONING_THINGSBOARD_PROFILE
      ? (JSON.parse(process.env.NG_COMMISSIONING_THINGSBOARD_PROFILE) as {
          credential_file: string;
          device: string;
          endpoint: string;
          mqtt: number;
          owner: string;
          token_file: string;
        })
      : undefined;
    if (platform) {
      if (
        !/^ng-tb-[a-f0-9]{32}$/.test(platform.owner) ||
        !/^https:\/\/127\.0\.0\.1:\d{1,5}$/.test(platform.endpoint) ||
        !/^[a-f0-9-]{36}$/.test(platform.device) ||
        !Number.isInteger(platform.mqtt) ||
        platform.mqtt <= 0 ||
        platform.mqtt > 65_535
      )
        throw new Error('Invalid owned ThingsBoard service');
      authorized.push(
        `${reader(
          2,
          'things_board',
          platform.endpoint,
        )}device_id=1\nentity="${platform.device}"\ncredential_file=${JSON.stringify(platform.credential_file)}\n`,
      );
    }
    if (process.env.NG_COMMISSIONING_TOPIC_ID) {
      const firstKafka = platform ? 4 : 3;
      for (const offset of [0, 1, 2, 3]) {
        authorized.push(
          reader(
            firstKafka + offset,
            'kafka',
            process.env.NG_TIME_KAFKA_BOOTSTRAP ?? '',
          ),
          reader(
            firstKafka + 4 + offset,
            'pulsar',
            process.env.NG_TIME_PULSAR_URL ?? '',
          ),
        );
      }
    }
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="opcua"\nendpoint="${endpoint}"\nsource_ip="127.0.0.1"\ninterface="${process.platform === 'darwin' ? 'lo0' : 'lo'}"\n${authorized.join(
          '',
        )}`,
      ),
    );
    const admin = await loginAdmin(request, gateway, password);
    const get = (path: string) => api(request, gateway, admin, 'GET', path);
    const post = (path: string, data?: unknown) =>
      api(request, gateway, admin, 'POST', path, data);
    const draft = await post('/commissioning/drafts', {
      request_id: randomUUID(),
      protocol: 'opcua',
      channel,
      devices: [],
    });
    const root = `/commissioning/drafts/${draft.draft_id}`;
    const task = await post(`${root}/tasks`, {
      expected_draft_rev: '1',
      mode: 'connect',
      duration_secs: 60,
      endpoint,
    });
    const job = `/commissioning/tasks/${task.task_id}`;
    const progress = async () => {
      const state = await get(job);
      if (
        ['cancelled', 'cleanup_unconfirmed', 'failed'].includes(state.phase)
      ) {
        const setupLog = await readFile(
          resolve(gateway.directory, 'gateway.log'),
          'utf8',
        );
        const facts = setupLog
          .split('\n')
          .filter((line) =>
            line.includes('commissioning task did not complete'),
          );
        throw new Error(JSON.stringify({ state, facts, peer: diagnostic() }));
      }
      return state;
    };
    await expect
      .poll(progress)
      .toMatchObject({ phase: 'connected', services: true, directory: true });
    const browse = async (revision: number, parent?: string) => {
      await post(`${job}/commands`, {
        draft_id: draft.draft_id,
        expected_draft_rev: String(revision),
        operation: parent === undefined ? 'services' : 'browse',
        parent,
      });
      await expect.poll(progress, { timeout: 15_000 }).toMatchObject({
        phase: 'connected',
        draft_rev: String(revision + 1),
        gaps: 0,
      });
      const result = await progress();
      const entries = await get(
        `${root}/entries?draft_rev=${result.draft_rev}&source_id=${result.source_id}`,
      );
      return { source_id: result.source_id, entries: entries.entries };
    };
    const services = await browse(1);
    const endpointRow = services.entries.find(
      (item: { configuration: { kind: string } }) =>
        item.configuration.kind === 'endpoint',
    );
    expect(endpointRow).toMatchObject({
      purpose: 'service',
      configuration: { url, matchesConfiguration: true },
    });
    const serverUri = endpointRow.configuration.serverUri;
    expect(serverUri.length).toBeGreaterThan(0);
    expect(records('browse')).toEqual([]);
    const objects = await browse(2, 'i=85');
    const namespace = 'nsu=urn:ng:a4:physical-device;s=';
    const first = objects.entries.find(
      (v: { label: string }) => v.label === 'First',
    );
    const second = objects.entries.find(
      (v: { label: string }) => v.label === 'Second',
    );
    expect(first).toMatchObject({
      purpose: 'point',
      native_id: `${namespace}First`,
      readable: true,
      writable: true,
      data_type: 5,
      sample: null,
    });
    expect(second).toMatchObject({
      purpose: 'point',
      native_id: `${namespace}Second`,
      readable: true,
      writable: false,
      data_type: 5,
      sample: null,
    });
    expect(
      objects.entries.find((v: { label: string }) => v.label === 'PumpA'),
    ).toMatchObject({ purpose: 'branch', native_id: `${namespace}PumpA` });
    const pump = await browse(3, `${namespace}PumpA`);
    const other = await browse(4, `${namespace}PumpB`);
    const method = (directory: typeof pump, name: string) =>
      directory.entries.find((v: { label: string }) => v.label === name);
    const apply = method(pump, 'Apply');
    const reset = method(pump, 'Reset');
    expect(apply, JSON.stringify(apply)).toMatchObject({
      purpose: 'action',
      writable: true,
      unavailable: null,
      configuration: {
        kind: 'opcua_method',
        signature: {
          object_id: `${namespace}PumpA`,
          method_id: `${namespace}PumpA.Apply`,
          server_uri: serverUri,
          inputs: [
            { name: 'setting', data_type: 5, value_rank: -1 },
            { name: 'enabled', data_type: 0, value_rank: -1 },
          ],
          outputs: [
            { name: 'serial', data_type: 8 },
            { name: 'current', data_type: 5 },
          ],
        },
      },
    });
    expect(reset).toMatchObject({
      purpose: 'action',
      configuration: { signature: { inputs: [], outputs: [] } },
    });
    expect(method(other, 'Apply').native_id).not.toBe(apply.native_id);
    expect(method(other, 'Apply').configuration.signature.object_id).toBe(
      `${namespace}PumpB`,
    );
    await post(`${job}/stop`);
    await expect
      .poll(progress)
      .toMatchObject({ phase: 'completed', draft_rev: '5' });
    expect(records('createItems')).toEqual([]);
    expect(records('readValues')).toEqual([]);
    expect(records('writeValues')).toEqual([]);
    expect(records('methodRequest')).toEqual([]);
    expect(await get('/channel/list')).toEqual([]);
    await api(request, gateway, admin, 'PATCH', root, {
      expected_draft_rev: '5',
      channel: { ...channel, driver_config: { ...driverConfig, serverUri } },
      devices: [
        {
          local_ref: 'unit',
          name: 'Bench actuators',
          device_type: 'UA equipment',
          driver_config: {},
        },
      ],
    });
    const feedback = (point_key: string, expected: unknown, stable_ms = 0) => [
      {
        point_key,
        expected,
        basis: 'source_good',
        require_change: true,
        stable_ms,
        timeout_ms: 5000,
      },
    ];
    const choose = (
      revision: number,
      source: string,
      ordinal: number,
      key: string,
      access: number,
      binding?: unknown,
      conditions?: unknown,
    ) =>
      post(`${root}/selections`, {
        expected_draft_rev: String(revision),
        source_id: source,
        ordinals: [ordinal],
        intent: 'add',
        choice: {
          device_ref: 'unit',
          key,
          access_mode: access,
          write_binding: binding,
          feedback: conditions,
        },
      });
    await choose(
      6,
      objects.source_id,
      first.ordinal,
      'setpoint',
      2,
      undefined,
      feedback('setpoint', { kind: 'written' }),
    );
    await choose(7, objects.source_id, second.ordinal, 'feedback', 0);
    const effect = {
      effect: { kind: 'nodes', nodes: [`${namespace}Second`] },
      output_limit: 2048,
    };
    await choose(
      8,
      pump.source_id,
      apply.ordinal,
      'apply',
      1,
      effect,
      feedback('feedback', { kind: 'argument', key: 'setting' }, 150),
    );
    await choose(
      9,
      pump.source_id,
      reset.ordinal,
      'reset',
      1,
      effect,
      feedback('feedback', { kind: 'constant', value: 0 }),
    );
    const review = await post(`${root}/preview`, { expected_draft_rev: '10' });
    expect(review, JSON.stringify(review)).toMatchObject({
      can_publish: true,
      new_devices: 1,
      new_points: 2,
      new_actions: 2,
      control_targets: 3,
      activation: 'start',
    });
    const beforePublish = records('browse').length;
    const change = await post('/commissioning/changes', {
      change_id: randomUUID(),
      draft_id: draft.draft_id,
      draft_rev: '10',
      preview_id: review.preview_id,
      preview_digest: review.preview_digest,
      confirmed_reconnect_channels: [],
    });
    const [activated] = change.channels;
    expect(activated, JSON.stringify(change)).toMatchObject({
      state: 'active',
      applied: '1',
    });
    const channelId = activated.channel_id;
    expect(activated.verification, JSON.stringify(activated)).toMatchObject({
      activated: true,
      expected: 2,
      gaps: '0',
      revision: '1',
    });
    const proofUrl = `/commissioning/verification-runs/${activated.verification.run_id}`;
    await expect
      .poll(() => get(proofUrl))
      .toMatchObject({
        summary: { state: 'complete', observed: 2, qualified: 2, gaps: '0' },
        rows: [
          {
            first_qualified: true,
            first: {
              observation: '1',
              sample: { value: 7, sourceQuality: { validity: 'good' } },
            },
          },
          {
            first_qualified: true,
            first: {
              observation: '1',
              sample: { value: 7, sourceQuality: { validity: 'good' } },
            },
          },
        ],
      });
    const [device] = await get(`/channel/${channelId}/sub-devices`);
    const installed = await get('/point/list');
    const setpoint = installed.find(
      (p: { key: string }) => p.key === 'setpoint',
    );
    expect(setpoint).toMatchObject({
      access_mode: 2,
      driver_config: { nodeId: `${namespace}First` },
    });
    const recheck = await post(
      `/commissioning/changes/${change.change_id}/verification-runs`,
      {
        channel_id: channelId,
        revision: '1',
        points: [setpoint.id],
        applications: [],
      },
    );
    const recheckUrl = `/commissioning/verification-runs/${recheck.run_id}`;
    await expect
      .poll(() => get(recheckUrl))
      .toMatchObject({
        summary: {
          state: 'complete',
          predecessor: activated.verification.run_id,
          expected: 1,
          qualified: 1,
          gaps: '0',
        },
      });
    const repeatProof = await get(recheckUrl);
    const [repeated] = repeatProof.rows;
    expect(repeated.first.sample.value).toBe(7);
    const originalProof = await get(proofUrl);
    const original = originalProof.rows.find(
      (r: { key: string }) => r.key === 'setpoint',
    );
    expect(BigInt(repeated.first.observation)).toBeGreaterThan(
      BigInt(original.first.observation),
    );
    expect(repeated.first.semantic).toBe(original.first.semantic);
    const actions = await get(`/action/by-device/${device.id}`);
    expect(actions).toHaveLength(2);
    const applyAction = actions.find(
      (item: { command: string }) => item.command === 'apply',
    );
    const resetAction = actions.find(
      (item: { command: string }) => item.command === 'reset',
    );
    expect(applyAction.target.signature).toEqual(apply.configuration.signature);
    expect(resetAction.target.signature.inputs).toEqual([]);
    await expect.poll(() => records('readValues').length).toBeGreaterThan(0);
    expect(records('browse').length).toBe(beforePublish);
    expect(records('methodRequest')).toEqual([]);
    const expected = {
      expected_channel_id: channelId,
      expected_device_id: device.id,
      expected_configuration_revision: '1',
      timeout_ms: 6000,
    };
    const command = {
      ...expected,
      operation: 'action',
      target_id: applyAction.id,
      input: { enabled: true, setting: 53 },
      idempotency_key: randomUUID(),
    };
    const send = '/control/operations';
    const submit = (body: unknown) =>
      request.post(`${gateway.origin}/api${send}`, {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${admin}`,
          Origin: gateway.origin,
        },
        data: body,
      });
    const unavailable = await submit({
      ...command,
      idempotency_key: randomUUID(),
    });
    expect(
      unavailable.status(),
      await unavailable.text(),
    ).toBeGreaterThanOrEqual(400);
    expect(records('methodRequest')).toEqual([]);
    const authorityId = randomUUID();
    const authority = await post('/control/authorities', {
      authorityId,
      label: 'Owned OPC UA reference server',
    });
    await post(`/control/authorities/${authorityId}/verify`, {
      expectedRevision: authority.revision,
      reason: 'Isolated software peer only',
      evidence: { port },
    });
    const deployedChannel = await get(`/channel/detail/${channelId}`);
    const route = await api(
      request,
      gateway,
      admin,
      'PUT',
      `/control/routes/${device.id}`,
      {
        authorityId,
        channelId,
        expectedRevision: null,
        reason: 'Bind reference server',
        routeSnapshot: deployedChannel.driver_config,
      },
    );
    await post(`/control/routes/${device.id}/verify`, {
      expectedRevision: route.revision,
      reason: 'Confirm controlled peer only',
      evidence: { serverUri, port },
    });
    const operation = async (input: unknown, state: string) => {
      const receipt = await post(send, input);
      const uri = `${send}/${receipt.operation_id}`;
      await expect
        .poll(
          async () => {
            const result = await get(uri);
            if (
              [
                'failed',
                'indeterminate',
                'notSent',
                'protocolRejected',
              ].includes(result.operation.state) &&
              result.operation.state !== state
            ) {
              throw new Error(JSON.stringify(result).slice(-3600));
            }
            return result.events.some(
              (e: { completion_fingerprint?: string }) =>
                e.completion_fingerprint,
            )
              ? result.operation.state
              : 'pending';
          },
          { timeout: 10_000 },
        )
        .toBe(state);
      return get(uri);
    };
    const verified = async (
      receipt: { operation: { operation_id: string } },
      key: string,
      before: number,
      after: number,
    ) => {
      const path = `${send}/${receipt.operation.operation_id}`;
      await expect
        .poll(
          async () => {
            const controlStatus = await get(path);
            return controlStatus.feedback;
          },
          { timeout: 7500 },
        )
        .toMatchObject([
          {
            condition: { rule: { point_key: key } },
            verdict: 'satisfied',
            baseline: { sample: { pointKey: key, value: before } },
            observation: {
              reason: 'new_matching_production_observation',
              reading: {
                sample: {
                  pointKey: key,
                  value: after,
                  sourceQuality: { validity: 'good' },
                },
              },
            },
          },
        ]);
      const settledStatus = await get(path);
      const [match] = settledStatus.feedback;
      expect(BigInt(match.observation.reading.observation)).toBeGreaterThan(
        BigInt(match.observation.boundary),
      );
      expect(BigInt(match.observation.boundary)).toBeGreaterThanOrEqual(
        BigInt(match.baseline.observation),
      );
      expect(match.baseline.point_key).toEqual(
        match.observation.reading.point_key,
      );
      expect(match.baseline.sample.origin).toEqual(
        match.observation.reading.sample.origin,
      );
      return match;
    };
    const malformed = await submit({
      ...command,
      input: { enabled: 1, setting: 53 },
      idempotency_key: randomUUID(),
    });
    expect(malformed.status(), await malformed.text()).toBeGreaterThanOrEqual(
      400,
    );
    expect(records('methodRequest')).toEqual([]);
    expect(records('browse').length).toBe(beforePublish);
    const write = await operation(
      {
        ...expected,
        operation: 'point_write',
        target_id: setpoint.id,
        input: 29,
        idempotency_key: randomUUID(),
      },
      'serviceAccepted',
    );
    expect(write.operation.state).toBe('serviceAccepted');
    await verified(write, 'setpoint', 7, 29);
    await installNativeArtifact(
      request,
      gateway,
      admin,
      'plugin',
      'ng_plugin_opcua_server',
    );
    const [plugin] = await get('/plugin/list');
    await post('/northward-app', {
      pluginId: plugin.id,
      name: 'Commissioning readback',
      config: {
        bind_addr: bind,
        advertised_endpoints: [endpointUrl],
        application_uri: 'urn:ng:commissioning:output',
        product_uri: 'urn:ng:commissioning:output-product',
        namespace_uri: northNamespace,
        trusted_client_certs: [],
        allow_no_security_endpoint: true,
        drop_policy: 'discard_oldest',
      },
      retryPolicy: {},
      queuePolicy: {
        latestCapacity: 1024,
        latestMaxBytes: 4 * 1024 * 1024,
        deliveryMaxInFlight: 4,
        deliveryMaxPayloadBytes: 65_536,
        deliveryTimeoutMs: 5000,
        deliveryRetryMs: 1000,
      },
    });
    const [app] = await get('/northward-app/list');
    await post('/northward-sub', {
      app_id: app.id,
      all_devices: true,
      device_ids: null,
      priority: 0,
    });
    await expect
      .poll(async () => {
        const northwardApps = await get('/northward-app/list');
        return northwardApps[0].connection_state?.phase;
      })
      .toBe('Connected');
    const actual = async (
      mode: string,
      key: string,
      value: number,
      mask: number,
    ) => {
      const path = `Commissioned pumps/Bench actuators/${key}`;
      const result = await probeReference(
        'opcua-control',
        process.env.NG_CONTROL_OPCUA_PYTHON ?? '',
        resolve(import.meta.dirname, 'fixtures/opcua_time_probe.py'),
        [endpointUrl, northNamespace, path, `commission-${mode}`],
      );
      expect(JSON.parse(result.stdout)).toMatchObject({
        node: path,
        namespace: northNamespace,
        status: [0, 0, 0],
        values: [value, mask, mask],
      });
    };
    const targeted = await post(
      `/commissioning/changes/${change.change_id}/verification-runs`,
      {
        channel_id: channelId,
        revision: '1',
        points: [setpoint.id],
        applications: [app.id],
      },
    );
    const targetUrl = `/commissioning/verification-runs/${targeted.run_id}?point_id=${setpoint.id}&app_id=${app.id}`;
    await expect
      .poll(() => get(targetUrl), { timeout: 12_000 })
      .toMatchObject({
        summary: {
          state: 'complete',
          observed: 1,
          qualified: 1,
          expected: 1,
          gaps: '0',
        },
        applications: [app.id],
        rows: [
          {
            key: 'setpoint',
            outputs: [
              {
                app_id: app.id,
                kind: 'delivery',
                field: 'Commissioned pumps/Bench actuators/setpoint',
                original: {
                  customer: 'unverified',
                  boundary: 'applied_locally',
                  output: {
                    state: 'local_node',
                    namespace: northNamespace,
                    node: 'Commissioned pumps/Bench actuators/setpoint',
                  },
                },
              },
            ],
          },
        ],
      });
    const requestedProof = await get(targetUrl);
    const [evidence] = requestedProof.rows;
    const [destination] = evidence.outputs;
    expect(BigInt(destination.original.observation)).toBeGreaterThanOrEqual(
      BigInt(evidence.first.observation),
    );
    expect(destination.original.delivery_id).toMatch(/^[a-f0-9-]{36}$/);
    expect(destination.original.sample_key).toContain(
      `/${evidence.first.point_key.slot}/${evidence.first.point_key.generation}/`,
    );
    const independent = async (
      window: string,
      receipt: { app_id: number; original: { delivery_id: string } },
    ) => {
      const key = {
        check_id: randomUUID(),
        point_id: setpoint.id,
        app_id: receipt.app_id,
        delivery_id: receipt.original.delivery_id,
      };
      const path = `/commissioning/verification-runs/${window}/readbacks`;
      const result = await post(path, key);
      if (result.finding === 'unavailable') {
        const traceLog = await readFile(
          resolve(gateway.directory, 'gateway.log'),
          'utf8',
        );
        const lines = traceLog
          .split('\n')
          .filter((line) => line.includes('Output readback'));
        throw new Error(JSON.stringify({ result, causes: lines.slice(-4) }));
      }
      expect(await post(path, key)).toEqual(result);
      // A prior check cannot be moved to a different delivery while retaining its ID.
      const changed = await request.post(`${gateway.origin}/api${path}`, {
        headers: {
          Authorization: `Bearer ${admin}`,
          'X-Gateway-Contract': 'boot',
          Origin: gateway.origin,
        },
        data: { ...key, delivery_id: randomUUID() },
      });
      expect(changed.status(), await changed.text()).toBe(409);
      return result;
    };
    await delay(2 * acquisitionPeriod);
    const inspected = await independent(targeted.run_id, destination);
    expect(inspected).toMatchObject({
      reader: `acceptance-${app.id}`,
      finding: 'superseded',
    });
    expect(inspected.observed_sha256).toMatch(/^[0-9a-f]{64}$/);
    const recentProof = await get(targetUrl);
    const historical = recentProof.rows;
    expect(
      historical[0].outputs.filter(
        (event: { kind: string }) => event.kind === 'delivery',
      ),
    ).toEqual([destination]);
    expect(
      historical[0].outputs.some(
        (event: { original: { finding?: string } }) =>
          event.original.finding === 'superseded',
      ),
    ).toBe(true);
    if (platform) {
      await installNativeArtifact(
        request,
        gateway,
        admin,
        'plugin',
        'ng_plugin_thingsboard',
      );
      const pluginList = await get('/plugin/list');
      const tb = pluginList.find(
        (v: { pluginType: string }) => v.pluginType === 'thingsboard',
      );
      await post('/northward-app', {
        pluginId: tb.id,
        name: 'Real isolated ThingsBoard',
        config: {
          connection: {
            mode: 'token',
            host: '127.0.0.1',
            port: platform.mqtt,
            client_id: 'commissioning-lab',
            access_token: await readFile(platform.token_file, 'utf8'),
          },
          // This disposable TB device has no preexisting MQTT session or gateway checkpoint.
          communication: { qos: 1, clean_session: true },
        },
        queuePolicy: {
          latestCapacity: 1024,
          latestMaxBytes: 4 * 1024 * 1024,
          deliveryMaxInFlight: 4,
          deliveryMaxPayloadBytes: 65_536,
          deliveryTimeoutMs: 5000,
          deliveryRetryMs: 1000,
        },
        retryPolicy: {},
      });
      const target = async () => {
        const installedApps = await get('/northward-app/list');
        return installedApps.find(
          (v: { name: string }) => v.name === 'Real isolated ThingsBoard',
        );
      };
      const targetApp = await target();
      expect(targetApp.id).toBe(2);
      expect(device.id).toBe(1);
      await post('/northward-sub', {
        app_id: targetApp.id,
        all_devices: false,
        device_ids: [device.id],
        priority: 0,
      });
      await expect
        .poll(async () => {
          const activeTarget = await target();
          return activeTarget.connection_state?.phase;
        })
        .toBe('Connected');
      const window = await post(
        `/commissioning/changes/${change.change_id}/verification-runs`,
        {
          channel_id: channelId,
          revision: '1',
          points: [setpoint.id],
          applications: [targetApp.id],
        },
      );
      const path = `/commissioning/verification-runs/${window.run_id}`;
      await expect
        .poll(() => get(path), { timeout: 15_000 })
        .toMatchObject({
          summary: { state: 'complete', qualified: 1, gaps: '0' },
        });
      const verificationFacts = await get(path);
      const [delivery] = verificationFacts.rows[0].outputs;
      expect(delivery).toMatchObject({
        kind: 'delivery',
        original: { customer: 'unverified', boundary: 'broker_acknowledged' },
      });
      await writeFile(
        testInfo.outputPath('thingsboard-emitted.json'),
        JSON.stringify(delivery.original.sample),
      );
      const reports = [];
      for (let step = 0; step < 6; step++) {
        const result = await independent(window.run_id, delivery);
        reports.push(result);
        if (result.finding !== 'not_found') break;
        await delay(500);
      }
      expect(reports.at(-1), JSON.stringify(reports)).toMatchObject({
        finding: 'matched',
        reader: 'acceptance-2',
      });
      const latestFacts = await get(path);
      const registered = latestFacts.rows[0].outputs;
      expect(
        registered.some(
          (row: { original: { finding?: string } }) =>
            row.original.finding === 'matched',
        ),
      ).toBe(true);
      await writeFile(
        testInfo.outputPath('thingsboard-inspection.json'),
        JSON.stringify(reports),
      );
      if (!combined) {
        await api(
          request,
          gateway,
          admin,
          'PUT',
          '/northward-app/change-status',
          {
            id: targetApp.id,
            status: 1,
            expectedRevision: targetApp.desired_revision,
          },
        );
      }
    }
    if (process.env.NG_COMMISSIONING_TOPIC_ID) {
      test.setTimeout(300_000);
      const peers = BrokerTimePeers.fromEnvironment('commissioning');
      if (!peers) throw new Error('Missing broker bindings');
      const mqtt = new Mosquitto('commissioning');
      try {
        const brokerPort = await mqtt.start();
        if (!platform) {
          await installNativeArtifact(
            request,
            gateway,
            admin,
            'plugin',
            'ng_plugin_thingsboard',
          );
        }
        const brokerPlugins = await get('/plugin/list');
        const tb = brokerPlugins.find(
          (v: { pluginType: string }) => v.pluginType === 'thingsboard',
        );
        await post('/northward-app', {
          pluginId: tb.id,
          name: 'Commissioning MQTT',
          config: {
            connection: {
              mode: 'none',
              host: '127.0.0.1',
              port: brokerPort,
              client_id: 'commissioning',
            },
            communication: { qos: 1 },
          },
          queuePolicy: {
            latestCapacity: 1024,
            latestMaxBytes: 4 * 1024 * 1024,
            deliveryMaxInFlight: 4,
            deliveryMaxPayloadBytes: 65_536,
            deliveryTimeoutMs: 5000,
            deliveryRetryMs: 1000,
          },
          retryPolicy: {},
        });
        const installedReaders = await get('/northward-app/list');
        const mqttApp = installedReaders.find(
          (v: { name: string }) => v.name === 'Commissioning MQTT',
        );
        await post('/northward-sub', {
          app_id: mqttApp.id,
          all_devices: false,
          device_ids: [device.id],
          priority: 0,
        });
        await peers.install(request, gateway, admin, device.id);
        const apps = () => get('/northward-app/list');
        const expectedCount = platform ? 11 : 10;
        expect(mqttApp.id).toBe(platform ? 3 : 2);
        await expect
          .poll(
            async () => {
              const liveApps = await apps();
              return liveApps.filter(
                (v: { connection_state?: { phase: string } }) =>
                  v.connection_state?.phase === 'Connected',
              ).length;
            },
            { timeout: 45_000 },
          )
          .toBe(expectedCount);
        const destinations = (await apps()) as {
          desired_revision: string;
          id: number;
        }[];
        const targets = destinations
          .map((item) => item.id)
          .toSorted((a, b) => a - b);
        // Reserve more than one ordinary production period so the reader must seek past entry zero.
        await delay(Math.max(1500, acquisitionPeriod * 2));
        const window = await post(
          `/commissioning/changes/${change.change_id}/verification-runs`,
          {
            channel_id: channelId,
            revision: '1',
            points: [setpoint.id],
            applications: targets,
          },
        );
        const path = `/commissioning/verification-runs/${window.run_id}`;
        await expect
          .poll(() => get(path), { timeout: 30_000, intervals: [25, 50, 50] })
          .toMatchObject({
            summary: { state: 'complete', qualified: 1, gaps: '0' },
          });
        const allEvidence = await get(path);
        const [row] = allEvidence.rows;
        expect(row.outputs, JSON.stringify(row)).toHaveLength(expectedCount);
        expect(
          row.outputs
            .map((entry: { app_id: number }) => entry.app_id)
            .toSorted((a: number, b: number) => a - b),
        ).toEqual(targets);
        const latestUa = row.outputs.find(
          (entry: { app_id: number }) => entry.app_id === app.id,
        );
        if (combined) {
          const fresh = await independent(window.run_id, latestUa);
          expect(fresh).toMatchObject({
            finding: 'matched',
            reader: 'acceptance-1',
          });
          expect(
            new Set(
              row.outputs.map(
                (entry: { original: { sample_key: string } }) =>
                  entry.original.sample_key,
              ),
            ).size,
          ).toBe(1);
          const verifiedTb = row.outputs.find(
            (entry: { app_id: number }) => entry.app_id === 2,
          );
          await writeFile(
            testInfo.outputPath('same-window-emission.json'),
            JSON.stringify({
              run: window.run_id,
              change: change.change_id,
              delivery: verifiedTb.original.delivery_id,
              observation: verifiedTb.original.observation,
              sample: verifiedTb.original.sample,
              ua: fresh,
            }),
          );
        }
        for (const receipt of row.outputs) {
          expect(receipt.kind, JSON.stringify(receipt)).toBe('delivery');
          expect(receipt.original.customer).toBe('unverified');
        }
        const all = row.outputs.map(
          (receipt: { original: { output: unknown } }) =>
            receipt.original.output,
        );
        const sent = row.outputs.find(
          (entry: { app_id: number }) => entry.app_id === mqttApp.id,
        ).original.output;
        expect(
          all.filter(
            (value: {
              position: { message_id?: { entry: string } };
              transport: string;
            }) =>
              value.transport === 'pulsar' &&
              value.position.message_id &&
              BigInt(value.position.message_id.entry) > 0n,
          ),
        ).toHaveLength(4);
        expect(sent).toMatchObject({
          state: 'encoded_sample',
          position: { qos: 1 },
        });
        // Let at least one further scheduled poll replace the UA latest value.
        await delay(Math.max(600, acquisitionPeriod * 2));
        const inspections = [];
        for (const receipt of row.outputs) {
          const check = await independent(window.run_id, receipt);
          let expected = 'matched';
          if (receipt.app_id === app.id) expected = 'superseded';
          else if (receipt.app_id === mqttApp.id) expected = 'unconfigured';
          else if (receipt.original.output.format === 'mapped')
            expected = 'original_only';
          inspections.push({
            id: receipt.app_id,
            name: receipt.original.output.transport,
            expected,
            actual: check.finding,
            reader: check.reader,
          });
        }
        // Equal values from this single observation must not exchange delivery receipts.
        const endpoint = `/commissioning/verification-runs/${window.run_id}/readbacks`;
        const attempts: {
          borrowed: number;
          observed: number;
          target: number;
        }[] = [];
        for (const event of row.outputs) {
          const other = row.outputs.find(
            (candidate: { app_id: number }) =>
              candidate.app_id !== event.app_id,
          );
          expect(other.original.sample.value).toEqual(
            event.original.sample.value,
          );
          expect(other.original.delivery_id).not.toBe(
            event.original.delivery_id,
          );
          const rejected = await request.post(
            `${gateway.origin}/api${endpoint}`,
            {
              headers: {
                Authorization: `Bearer ${admin}`,
                'X-Gateway-Contract': 'boot',
                Origin: gateway.origin,
              },
              data: {
                point_id: setpoint.id,
                app_id: event.app_id,
                delivery_id: other.original.delivery_id,
                check_id: randomUUID(),
              },
            },
          );
          expect(rejected.status(), await rejected.text()).toBe(404);
          attempts.push({
            target: event.app_id,
            borrowed: other.app_id,
            observed: rejected.status(),
          });
        }
        const failures = inspections.filter((v) => v.expected !== v.actual);
        if (failures.length > 0) {
          const observedLog = await readFile(
            resolve(gateway.directory, 'gateway.log'),
            'utf8',
          );
          const diagnostics = observedLog
            .split('\n')
            .filter((s) => s.includes('Output readback'));
          throw new Error(
            JSON.stringify({ failures, diagnostics: diagnostics.slice(-8) }),
          );
        }
        if (combined) {
          expect(inspections).toContainEqual(
            expect.objectContaining({
              id: 2,
              actual: 'matched',
              reader: 'acceptance-2',
            }),
          );
          await writeFile(
            testInfo.outputPath('same-window-inspections.json'),
            JSON.stringify(inspections),
          );
        }
        await mqtt.commissioned(sent.payload_sha256);
        await peers.commissioned(Date.now(), all);
        for (const destination of destinations.filter((v) => v.id !== app.id)) {
          await api(
            request,
            gateway,
            admin,
            'PUT',
            '/northward-app/change-status',
            {
              id: destination.id,
              status: 1,
              expectedRevision: destination.desired_revision,
            },
          );
        }
        const oldChecks = [];
        for (const original of row.outputs) {
          if (original.app_id === app.id || original.app_id === mqttApp.id)
            continue;
          const invalidated = await post(endpoint, {
            point_id: setpoint.id,
            app_id: original.app_id,
            delivery_id: original.original.delivery_id,
            check_id: randomUUID(),
          });
          expect(invalidated, JSON.stringify(invalidated)).toMatchObject({
            finding: 'unavailable',
          });
          const old = await get(
            `${path}?point_id=${setpoint.id}&app_id=${original.app_id}`,
          );
          const originalPath = old.rows[0].outputs;
          expect(
            originalPath.filter((e: { kind: string }) => e.kind === 'delivery'),
          ).toEqual([original]);
          const previous = inspections.find((v) => v.id === original.app_id);
          if (!previous) throw new Error('Missing prior independent reading');
          expect(
            originalPath.some(
              (e: { original: { finding?: string } }) =>
                e.original.finding === previous.expected,
            ),
          ).toBe(true);
          oldChecks.push({
            target: original.app_id,
            finding: invalidated.finding,
          });
        }
        await writeFile(
          testInfo.outputPath('same-window-rejections.json'),
          JSON.stringify({ oldChecks, attempts }),
        );
      } finally {
        await mqtt.stop();
      }
    }
    await actual('restricted', 'setpoint', 29, 1);
    const controlAddress = {
      channel_id: channelId,
      device_id: device.id,
      operation: 'point_write',
      target_id: setpoint.id,
    };
    const scopeUrl = '/commissioning/control-access';
    const access = await get(
      `${scopeUrl}?channel_id=${channelId}&device_id=${device.id}&operation=point_write&target_id=${setpoint.id}`,
    );
    expect(access.applications).toContainEqual(
      expect.objectContaining({ id: app.id, granted: false }),
    );
    expect(access).toMatchObject({
      feedback_stale: false,
      feedback: [
        { point_id: setpoint.id, rule: { expected: { kind: 'written' } } },
      ],
    });
    const grant = {
      ...controlAddress,
      expected_digest: access.digest,
      applications: [app.id],
      reason: 'Allow this one software setting',
    };
    const enabled = await api(request, gateway, admin, 'PUT', scopeUrl, grant);
    expect(enabled.applications).toContainEqual(
      expect.objectContaining({ id: app.id, granted: true }),
    );
    expect(enabled.feedback).toEqual(access.feedback);
    await actual('granted', 'setpoint', 29, 3);
    const stale = await request.put(`${gateway.origin}/api${scopeUrl}`, {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${admin}`,
        Origin: gateway.origin,
      },
      data: grant,
    });
    expect(stale.status(), await stale.text()).toBe(409);
    // Removing the source device and later resubscribing to it must not revive an old write.
    const subscriptions = await get(`/northward-sub/page?app_id=${app.id}`);
    const selected = subscriptions.records[0];
    const inspectAccess = () =>
      get(
        `${scopeUrl}?channel_id=${channelId}&device_id=${
          device.id
        }&operation=point_write&target_id=${setpoint.id}`,
      );
    await api(request, gateway, admin, 'PUT', '/northward-sub', {
      id: selected.id,
      all_devices: false,
      device_ids: [],
    });
    const grantScope = await inspectAccess();
    expect(grantScope.applications).not.toContainEqual(
      expect.objectContaining({ id: app.id }),
    );
    await api(request, gateway, admin, 'PUT', '/northward-sub', {
      id: selected.id,
      all_devices: true,
      device_ids: null,
    });
    const restored = await inspectAccess();
    expect(restored.applications).toContainEqual(
      expect.objectContaining({ id: app.id, granted: false }),
    );
    await actual('resubscribed', 'setpoint', 29, 1);
    const again = await api(request, gateway, admin, 'PUT', scopeUrl, {
      ...grant,
      expected_digest: restored.digest,
      reason: 'Restore only after explicit authorization',
    });
    await actual('regranted', 'setpoint', 29, 3);
    await api(request, gateway, admin, 'PUT', scopeUrl, {
      ...controlAddress,
      expected_digest: again.digest,
      applications: [],
      reason: 'Revoke the exact setting',
    });
    await actual('revoked', 'setpoint', 29, 1);
    const completed = await operation(command, 'protocolSucceeded');
    await actual('applied', 'feedback', 53, 1);
    const appliedProof = await verified(completed, 'feedback', 7, 53);
    const event = completed.events.find(
      (e: { evidence?: { response?: { outputs: unknown[] } } }) =>
        e.evidence?.response?.outputs,
    );
    expect(event, JSON.stringify(completed.events)).toMatchObject({
      evidence: {
        response: {
          outputs: [
            { name: 'serial', value: '9007199254740993' },
            { name: 'current', value: 53 },
          ],
        },
      },
    });
    const afterCall = records('browse').length;
    expect(afterCall).toBeGreaterThan(beforePublish);
    const duplicateOperation = await post(send, command);
    expect(duplicateOperation.operation_id).toBe(
      completed.operation.operation_id,
    );
    const conflict = await submit({
      ...command,
      input: { enabled: true, setting: 54 },
    });
    expect(conflict.status(), await conflict.text()).toBe(409);
    expect(records('browse').length).toBe(afterCall);
    expect(records('methodApplied')).toHaveLength(1);
    const cleared = await operation(
      {
        ...command,
        target_id: resetAction.id,
        input: {},
        idempotency_key: randomUUID(),
      },
      'protocolSucceeded',
    );
    await actual('cleared', 'feedback', 0, 1);
    await verified(cleared, 'feedback', 53, 0);
    const checkedOperation = await get(
      `${send}/${completed.operation.operation_id}`,
    );
    expect(checkedOperation.feedback).toEqual([appliedProof]);
    expect(JSON.stringify(cleared.events)).toContain('"outputs":[]');
    expect(records('methodRequest').map((v) => v.method)).toEqual([
      'ns=2;s=PumpA.Apply',
      'ns=2;s=PumpA.Reset',
    ]);
    expect(records('methodApplied').map((v) => v.value)).toEqual([53, 0]);
    expect(records('writeValues')).toHaveLength(1);
    // With the same successful Method status, an unmet condition and an already
    // matching baseline must not be reported as new physical changes.
    const configure = async (id: number) => {
      const scope = await get(
        `${scopeUrl}?channel_id=${channelId}&device_id=${device.id}&operation=action&target_id=${id}`,
      );
      const rules = scope.feedback.map((item: { rule: object }) => ({
        ...item.rule,
        timeout_ms: 1250,
      }));
      const change = {
        channel_id: channelId,
        device_id: device.id,
        operation: 'action',
        target_id: id,
        expected_digest: scope.digest,
        applications: [],
        reason: 'Independent feedback with a short deadline',
        feedback: rules,
      };
      const refusedBinding = await request.put(
        `${gateway.origin}/api${scopeUrl}`,
        {
          headers: {
            'X-Gateway-Contract': 'boot',
            Authorization: `Bearer ${admin}`,
            Origin: gateway.origin,
          },
          data: {
            ...change,
            feedback: [{ ...rules[0], point_key: 'unbound' }],
          },
        },
      );
      expect(refusedBinding.status()).toBeGreaterThanOrEqual(400);
      const revised = await api(
        request,
        gateway,
        admin,
        'PUT',
        scopeUrl,
        change,
      );
      expect(revised).toMatchObject({
        feedback_stale: false,
        feedback: [{ rule: { timeout_ms: 1250 } }],
      });
    };
    await configure(applyAction.id);
    const noEffect = await operation(
      {
        ...command,
        idempotency_key: randomUUID(),
        input: { setting: 99, enabled: false },
      },
      'protocolSucceeded',
    );
    await expect
      .poll(() => get(`${send}/${noEffect.operation.operation_id}`))
      .toMatchObject({
        operation: { state: 'protocolSucceeded' },
        feedback: [
          {
            verdict: 'mismatch',
            observation: { reading: { sample: { value: 0 } } },
          },
        ],
      });
    await configure(resetAction.id);
    const same = await operation(
      {
        ...command,
        target_id: resetAction.id,
        input: {},
        idempotency_key: randomUUID(),
      },
      'protocolSucceeded',
    );
    await expect
      .poll(() => get(`${send}/${same.operation.operation_id}`))
      .toMatchObject({
        operation: { state: 'protocolSucceeded' },
        feedback: [
          { verdict: 'already_met', baseline: { sample: { value: 0 } } },
        ],
      });
    expect(records('methodApplied').map((v) => v.value)).toEqual([53, 0, 0, 0]);
    await publishFixture(
      request,
      gateway,
      admin,
      'PUT',
      '/channel/change-status',
      { id: channelId, status: 1 },
    );
    const replayedOperation = await post(send, command);
    expect(replayedOperation.operation_id).toBe(
      completed.operation.operation_id,
    );
    expect(records('methodApplied')).toHaveLength(4);
    const originalFeedback = await get(
      `${send}/${completed.operation.operation_id}`,
    );
    expect(originalFeedback.feedback).toEqual([appliedProof]);
    await gateway.restart();
    const newSession = await loginAdmin(request, gateway, password);
    const recentFeedback = await api(
      request,
      gateway,
      newSession,
      'GET',
      `${send}/${completed.operation.operation_id}`,
    );
    expect(recentFeedback.feedback).toEqual([appliedProof]);
    const resumedVerification = await api(
      request,
      gateway,
      newSession,
      'GET',
      proofUrl,
    );
    expect(resumedVerification.summary).toMatchObject({
      expected: 2,
      qualified: 2,
      state: 'complete',
    });
    const oldProof = await api(request, gateway, newSession, 'GET', targetUrl);
    expect(oldProof.rows).toEqual(historical);
    expect(records('methodApplied')).toHaveLength(4);
  } finally {
    await close();
  }
});

test('OPC UA browser browses an isolated server, publishes a write and a Method and checks live feedback', async ({
  gateway,
  request,
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const { port, records, close } = await startBench('commissioningUi');
  const ns = 'nsu=urn:ng:a4:physical-device;s=';
  const endpoint = `127.0.0.1:${port}`;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await expect.poll(() => records('ready').length).toBe(1);
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_opcua',
    );
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="opcua"\nendpoint="${
          endpoint
        }"\nsource_ip="127.0.0.1"\ninterface="${
          process.platform === 'darwin' ? 'lo0' : 'lo'
        }"\n`,
      ),
    );
    const admin = await loginAdmin(request, gateway, password);
    const get = (path: string) => api(request, gateway, admin, 'GET', path);
    const post = (path: string, data: unknown) =>
      api(request, gateway, admin, 'POST', path, data);
    await page.setViewportSize({ width: 1580, height: 1040 });
    await enterWorkspace(page, gateway, password);
    const item = (id: string) => page.getByTestId(id);
    const row = (name: string) =>
      item('candidate-table').getByText(name, { exact: true });
    await item('create-draft').click();
    await addDevice(page, '现场泵组', 'UA equipment');
    await item('channel-name').fill('试验泵');
    await item('ua-url').fill(`opc.tcp://${endpoint}/`);
    await page.getByText('使用轮询采集', { exact: true }).click();
    await page.getByLabel('轮询周期（毫秒）', { exact: true }).fill('250');
    await item('enable-on-commit').click();
    await item('save-connection').click();
    await item('connect').click();
    await item('find-services').click();
    await expect(item('candidate-table')).toContainText('服务');
    expect(records('getEndpoints').length).toBeGreaterThan(0);
    expect(records('findServers')).toHaveLength(1);
    expect(records('browse')).toEqual([]);
    await item('step-sources').click();
    await item('browse-directory').click();
    await row('PumpA').click();
    await item('browse-child').click();
    await row('Apply').click();
    await expect(item('binding')).toContainText('PumpA.Apply');
    await expect(item('apply-binding')).toBeDisabled();
    await item('stop-task').click();
    await item('bind-server').click();
    await confirmPopover(page);
    await expect(item('stop-task')).toHaveCount(0);
    expect(records('writeValues')).toEqual([]);
    expect(records('methodRequest')).toEqual([]);
    expect(records('readValues')).toEqual([]);
    expect(await get('/channel/list')).toEqual([]);
    await item('source-isolated').nth(1).click();
    await row('First').click();
    await item('business-key').fill('setpoint');
    await item('binding-access').click();
    await selectOption(page, '读写');
    await item('binding').getByRole('button', { name: '添加条件' }).click();
    await page.getByLabel('同设备下的反馈点业务键').fill('setpoint');
    await item('binding-ack').click();
    await item('apply-binding').click();
    await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible();
    await row('Second').click();
    await item('business-key').fill('feedback');
    await item('apply-binding').click();
    await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible();
    await item('source-isolated').first().click();
    await row('Apply').click();
    await item('business-key').fill('apply');
    await item('method-effects').fill(`${ns}Second`);
    await item('binding').getByRole('button', { name: '添加条件' }).click();
    await page.getByLabel('同设备下的反馈点业务键').fill('feedback');
    await item('binding')
      .locator('.ant-select')
      .filter({ hasText: '指定值' })
      .click();
    await selectOption(page, '动作的必填参数');
    await page.getByLabel('必填参数名').fill('setting');
    await item('binding-ack').click();
    await item('apply-binding').click();
    await expect(page.getByText('已选 3 项', { exact: true })).toBeVisible();
    await item('review-change').click();
    await expect(item('count-newActions')).toHaveText('1');
    await expect(item('count-newPoints')).toHaveText('2');
    await item('publish-change').click();
    await expect(item('proof-qualified')).toHaveText('2');
    await expect(item('activation-state')).toHaveText('配置已生效');
    const [channel] = await get('/channel/list');
    const [device] = await get(`/channel/${channel.id}/sub-devices`);
    const [action] = await get(`/action/by-device/${device.id}`);
    const installed = await get('/point/list');
    const setpoint = installed.find(
      (p: { key: string }) => p.key === 'setpoint',
    );
    const feedbackPoint = installed.find(
      (p: { key: string }) => p.key === 'feedback',
    );
    const proofText = (point: number) =>
      page.getByText(`点位 #${point} · 已观测到目标状态`, { exact: true });
    expect(action.target.signature.method_id).toBe(`${ns}PumpA.Apply`);
    expect(setpoint.access_mode).toBe(2);
    expect(records('methodRequest')).toEqual([]);
    expect(records('writeValues')).toEqual([]);
    const authorityId = randomUUID();
    const authority = await post('/control/authorities', {
      authorityId,
      label: 'Browser test pump',
    });
    await post(`/control/authorities/${authorityId}/verify`, {
      expectedRevision: authority.revision,
      reason: 'Independent loopback fixture',
      evidence: { port },
    });
    const readChannel = await get(`/channel/detail/${channel.id}`);
    const routeSnapshot = readChannel.driver_config;
    const route = await api(
      request,
      gateway,
      admin,
      'PUT',
      `/control/routes/${device.id}`,
      {
        authorityId,
        channelId: channel.id,
        expectedRevision: null,
        reason: 'Commissioning simulation',
        routeSnapshot,
      },
    );
    await post(`/control/routes/${device.id}/verify`, {
      expectedRevision: route.revision,
      reason: 'Confirmed local endpoint',
      evidence: { port, serverUri: routeSnapshot.serverUri },
    });
    const controls = `${
      gateway.origin
    }/#/maintenance/device-operations?channel_id=${channel.id}&device_id=${
      device.id
    }`;
    const execute = async (expected: unknown, feedbackId: number) => {
      await page
        .getByRole('button', { name: '执行设备操作', exact: true })
        .click();
      const shown = await item('confirmed-control-input').innerText();
      expect(JSON.parse(shown)).toEqual(expected);
      const response = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          r.url().endsWith('/control/operations'),
      );
      await page.getByRole('button', { name: '确认执行', exact: true }).click();
      const sent = await response;
      expect(sent.status(), await sent.text()).toBe(200);
      const responseBody = await sent.json();
      const operation = responseBody.data;
      await expect
        .poll(() => get(`/control/operations/${operation.operation_id}`))
        .toMatchObject({ feedback: [{ verdict: 'satisfied' }] });
      await expect(proofText(feedbackId)).toBeVisible();
      return operation.operation_id;
    };
    await page.goto(
      `${controls}&operation=point_write&target_id=${setpoint.id}`,
    );
    await expect(item('manage-access')).toBeVisible();
    await item('manage-access').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('setpoint');
    await dialog.getByText('重新指定反馈条件', { exact: false }).click();
    await dialog.getByLabel('稳定时长（毫秒）').fill('150');
    await item('access-reason').fill(
      'Check stable samples from the simulated pump',
    );
    await item('access-confirm').click();
    await dialog.getByRole('button', { name: '保存授权与反馈' }).click();
    await expect(dialog).toHaveCount(0);
    expect(records('writeValues')).toEqual([]);
    await page.getByLabel('First', { exact: false }).fill('29');
    const first = await execute(29, setpoint.id);
    const proof = await get(`/control/operations/${first}`);
    expect(proof.feedback[0].condition.rule.stable_ms).toBe(150);
    await page.goto(`${controls}&operation=action&target_id=${action.id}`);
    await expect(item('manage-access')).toBeVisible();
    await page.getByLabel('setting', { exact: false }).fill('53');
    await page.getByLabel('enabled', { exact: false }).click();
    await selectOption(page, 'true');
    await page.screenshot({ path: testInfo.outputPath('method-input.png') });
    expect(records('methodRequest')).toEqual([]);
    const operation = await execute(
      { setting: 53, enabled: true },
      feedbackPoint.id,
    );
    expect(records('methodApplied').map((row) => row.value)).toEqual([53]);
    expect(records('writeValues')).toHaveLength(1);
    const history = await get(`/control/operations/${operation}`);
    expect(JSON.stringify(history.events)).toContain('9007199254740993');
    await page.reload();
    await expect(proofText(feedbackPoint.id)).toBeVisible();
    expect(records('methodApplied')).toHaveLength(1);
    expect(errors).toEqual([]);
    await page.goto('about:blank');

    // The independent station performs the action, then suppresses the second
    // CallResponse at the transport boundary. Kill only this disposable host.
    const send = '/control/operations';
    const interrupted = {
      operation: 'action',
      target_id: action.id,
      expected_channel_id: channel.id,
      expected_device_id: device.id,
      expected_configuration_revision:
        readChannel.configuration.desired_revision,
      timeout_ms: 6000,
      idempotency_key: randomUUID(),
      input: { enabled: true, setting: 71 },
    };
    const issued = await post(send, interrupted);
    const status = `${send}/${issued.operation_id}`;
    await expect
      .poll(() => records('withheldCallResponse'))
      .toMatchObject([{ status: 0 }]);
    expect(records('methodApplied').map((row) => row.value)).toEqual([53, 71]);
    const inFlight = await get(status);
    expect(inFlight.operation).toMatchObject({
      operation_id: issued.operation_id,
      state: 'dispatching',
      phase: 'action',
    });
    await gateway.restartAfterCrash();
    const recovered = await loginAdmin(request, gateway, password);
    const read = (path: string) =>
      api(request, gateway, recovered, 'GET', path);
    const unresolved = {
      operation_id: issued.operation_id,
      deadline: issued.deadline,
      state: 'indeterminate',
      phase: 'action',
    };
    await expect
      .poll(() => read(status))
      .toMatchObject({ operation: unresolved });
    await expect
      .poll(() => read(`/channel/detail/${channel.id}`))
      .toMatchObject({ connection_state: { phase: 'Connected' } });
    const retained = await read(`${send}?audience=mine&unresolved_only=true`);
    expect(
      retained.items.map((row: { operation_id: string }) => row.operation_id),
    ).toEqual([issued.operation_id]);
    const before = records('readValues').length;
    const replay = await api(
      request,
      gateway,
      recovered,
      'POST',
      send,
      interrupted,
    );
    expect(replay.operation_id).toBe(issued.operation_id);
    const occupied = await request.post(`${gateway.origin}/api${send}`, {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${recovered}`,
        Origin: gateway.origin,
      },
      data: { ...interrupted, idempotency_key: randomUUID() },
      maxRetries: 0,
    });
    expect(occupied.status(), await occupied.text()).toBe(409);
    await expect
      .poll(() => records('readValues').length)
      .toBeGreaterThan(before);
    const final = await read(status);
    expect(final.operation).toMatchObject(unresolved);
    expect(
      final.events.some(
        (e: { evidence?: { response?: unknown } }) => e.evidence?.response,
      ),
    ).toBe(false);
    expect(records('methodRequest')).toHaveLength(2);
    expect(records('methodApplied').map((row) => row.value)).toEqual([53, 71]);
    expect(records('withheldCallResponse')).toHaveLength(1);
    expect(records('writeValues')).toHaveLength(1);
  } finally {
    await close();
  }
});
test('OPC UA protected sign-in reuses one application identity and refuses replaced local credentials before publication', async ({
  gateway,
  request,
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const enrollment = resolve(gateway.directory, 'opcua-enrollment');
  const secret = randomBytes(32).toString('hex');
  await writeFile(enrollment, secret, { flag: 'wx', mode: 0o600 });
  const peer = await startBench('commissioningSecure', [enrollment]);
  const { records, diagnostic } = peer;
  try {
    await expect
      .poll(() => records('serverCertificate').length, {
        timeout: 12_000,
        message: 'Wait for secure independent service',
      })
      .toBe(1);
    const serverCert = Buffer.from(
      records('serverCertificate')[0].der,
      'base64',
    );
    const fingerprint = createHash('sha256').update(serverCert).digest('hex');
    const endpoint = `127.0.0.1:${peer.port}`;
    const url = `opc.tcp://${endpoint}/`;
    const applicationUri = 'urn:ng:commissioning:operator';
    const serverUri = 'urn:ng:independent:station';
    const local = {
      nonce: randomBytes(32).toString('hex'),
      url,
      applicationUri,
      serverUri,
      securityPolicy: 3,
      serverCertificateSha256: fingerprint,
      identity: {
        kind: 'userPassword',
        username: 'bench-operator',
        password: secret,
      },
    };
    const bytes = JSON.stringify(local);
    const credentialRef = createHash('sha256').update(bytes).digest('hex');
    const directory = resolve(gateway.directory, 'credentials/opcua');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const location = resolve(directory, `${credentialRef}.json`);
    await writeFile(location, bytes, { flag: 'wx', mode: 0o600 });
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_opcua',
    );
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="opcua"\nendpoint="${
          endpoint
        }"\ninterface="${
          process.platform === 'darwin' ? 'lo0' : 'lo'
        }"\nsource_ip="127.0.0.1"\n`,
      ),
    );
    const admin = await loginAdmin(request, gateway, password);
    const get = (path: string) => api(request, gateway, admin, 'GET', path);
    const item = (id: string) => page.getByTestId(id);
    const failures: string[] = [];
    const exposed: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));
    page.on('request', (message) => {
      if (
        [message.url(), message.postData() ?? ''].some((text) =>
          text.includes(secret),
        )
      )
        exposed.push('browser request');
    });
    await page.setViewportSize({ width: 1536, height: 1050 });
    await enterWorkspace(page, gateway, password);
    await item('create-draft').click();
    await addDevice(page, 'Protected pump', 'UA device');
    await item('channel-name').fill('Secure acquisition');
    await item('ua-url').fill(url);
    await item('client-uri').fill(applicationUri);
    await item('ua-policy').click();
    await selectOption(page, 'Basic256Sha256');
    await item('ua-mode').click();
    await selectOption(page, 'SignAndEncrypt');
    await item('ua-user').click();
    await selectOption(page, '本机用户名和密码');
    await item('ua-reference').fill(credentialRef);
    await item('server-certificate').setInputFiles({
      name: 'server.der',
      mimeType: 'application/pkix-cert',
      buffer: serverCert,
    });
    await expect(item('certificate-summary')).toContainText(fingerprint);
    await expect(item('certificate-summary')).toContainText(serverUri);
    await page.screenshot({ path: testInfo.outputPath('trust-review.png') });
    await item('approve-server-certificate').click();
    await page.getByText('使用轮询采集', { exact: true }).click();
    await item('enable-on-commit').click();
    await item('save-connection').click();
    const draftId = new URLSearchParams(page.url().split('?')[1]).get('draft');
    if (!draftId) throw new Error('Expected current draft');
    const root = `/commissioning/drafts/${draftId}`;
    await expect(item('connect')).toBeEnabled();
    const start = await get(root);
    expect(start.channel.driver_config.auth).toEqual({
      kind: 'userPassword',
      credentialRef,
    });
    expect(JSON.stringify(start).includes(secret)).toBe(false);
    const raw = await request.patch(`${gateway.origin}/api${root}`, {
      headers: {
        Authorization: `Bearer ${admin}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
      data: {
        expected_draft_rev: start.draft_rev,
        channel: {
          ...start.channel,
          driver_config: {
            ...start.channel.driver_config,
            auth: {
              kind: 'userPassword',
              username: 'unsafe',
              password: 'rejected-unmanaged-input',
            },
          },
        },
      },
    });
    expect(raw.status()).toBe(422);
    const rejectedBody = await raw.text();
    expect(rejectedBody.includes('rejected-unmanaged-input')).toBe(false);
    await item('connect').click();
    await item('find-services').click();
    await item('candidate-table')
      .getByText(/SignAndEncrypt/u)
      .first()
      .click();
    await expect(item('binding')).toContainText(fingerprint);
    const download = page.waitForEvent('download');
    await item('download-client').click();
    const publicIdentity = await download;
    const clientCert = await readFile(await publicIdentity.path());
    const clientSha = createHash('sha256').update(clientCert).digest('hex');
    expect(publicIdentity.suggestedFilename()).toBe(
      `opcua-client-${clientSha}.der`,
    );
    expect(records('login')).toEqual([]);
    await item('step-sources').click();
    await item('browse-directory').click();
    try {
      await expect(
        item('candidate-table').getByText('First', { exact: true }),
      ).toBeVisible({ timeout: 15_000 });
    } catch (error) {
      const securityLog = await readFile(
        resolve(gateway.directory, 'gateway.log'),
        'utf8',
      );
      const detail = securityLog
        .split('\n')
        .filter((line) =>
          /Bad[A-Z]|Failed|Rejected|commissioning task|certificate|secure channel/i.test(
            line,
          ),
        )
        .slice(-15)
        .map((line) => line.slice(0, 460));
      const details = JSON.stringify({
        host: detail,
        peer: diagnostic()
          .split('\n')
          .filter((line) => !line.includes('NG_REFERENCE'))
          .slice(-14),
      });
      if (!details.includes(secret)) throw new Error(details, { cause: error });
      throw new Error('Sensitive data appeared in the diagnostic output');
    }
    expect(records('login')).toEqual([
      { event: 'login', accepted: true, certificate: clientSha },
    ]);
    expect(records('readValues')).toEqual([]);
    expect(records('writeValues')).toEqual([]);
    expect(await get('/channel/list')).toEqual([]);
    await item('stop-task').click();
    await expect(item('stop-task')).toHaveCount(0);
    await item('source-isolated').nth(1).click();
    await item('candidate-table')
      .getByText(/SignAndEncrypt/u)
      .first()
      .click();
    await item('bind-server').click();
    await confirmPopover(page);
    await expect
      .poll(async () => {
        const securedDraft = await get(root);
        return securedDraft.channel.driver_config.clientCertificateSha256;
      })
      .toBe(clientSha);
    await item('source-isolated').first().click();
    await item('candidate-table').getByText('First', { exact: true }).click();
    await item('business-key').fill('protected');
    await item('apply-binding').click();
    await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible();
    await item('review-change').click();
    await expect(item('count-newPoints')).toHaveText('1');
    expect(records('login')).toHaveLength(1);
    // Change the private file after review but before the final native precondition.
    await writeFile(
      location,
      JSON.stringify({ ...local, url: `${url}different/` }),
    );
    const blocked = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' &&
        r.url().endsWith('/commissioning/changes'),
    );
    await item('publish-change').click();
    const denied = await blocked;
    expect([409, 422]).toContain(denied.status());
    const denialBody = await denied.text();
    expect(denialBody.includes(secret)).toBe(false);
    expect(await get('/channel/list')).toEqual([]);
    expect(records('login')).toHaveLength(1);
    await writeFile(location, bytes);
    await page.reload();
    await item('review-change').or(item('refresh-review')).click();
    await expect(item('publish-change')).toBeEnabled();
    await item('publish-change').click();
    await expect(item('activation-state')).toHaveText('配置已生效', {
      timeout: 15_000,
    });
    await expect(item('proof-qualified')).toHaveText('1', { timeout: 15_000 });
    await expect
      .poll(() => records('login'))
      .toEqual([
        { event: 'login', accepted: true, certificate: clientSha },
        { event: 'login', accepted: true, certificate: clientSha },
      ]);
    const [channel] = await get('/channel/list');
    const configured = await get(`/channel/detail/${channel.id}`);
    expect(configured.driver_config.auth).toEqual({
      kind: 'userPassword',
      credentialRef,
    });
    expect(configured.driver_config.clientCertificateSha256).toEqual(clientSha);
    expect(records('writeValues')).toHaveLength(0);
    expect(records('methodRequest')).toHaveLength(0);
    expect(records('createItems')).toHaveLength(0);
    const database = await readFile(
      resolve(gateway.directory, 'data/ng-gateway.db'),
    );
    const log = await readFile(
      resolve(gateway.directory, 'gateway.log'),
      'utf8',
    );
    expect(exposed).toEqual([]);
    expect(
      database.includes(Buffer.from(secret)) ||
        log.includes(secret) ||
        diagnostic().includes(secret),
    ).toBe(false);
    expect(failures).toEqual([]);
  } finally {
    await peer.close();
  }
});

test('OPC UA protected discovery refuses an unrelated server, an absent user profile and a CA identity without sending login', async ({
  gateway,
  request,
}) => {
  test.setTimeout(90_000);
  const path = resolve(gateway.directory, 'opcua-enrollment');
  const secret = randomBytes(32).toString('hex');
  await writeFile(path, secret, { flag: 'wx', mode: 0o600 });
  const peer = await startBench('commissioningCA', [path]);
  try {
    await expect
      .poll(() => peer.records('serverCertificate').length, { timeout: 12_000 })
      .toBe(1);
    const der: string = peer.records('serverCertificate')[0].der;
    const digest = createHash('sha256')
      .update(Buffer.from(der, 'base64'))
      .digest('hex');
    const endpoint = `127.0.0.1:${peer.port}`;
    const url = `opc.tcp://${endpoint}/`;
    const serverUri = 'urn:ng:independent:station';
    const applicationUri = 'urn:ng:commissioning:rejection';
    const profile = JSON.stringify({
      url,
      applicationUri,
      serverUri,
      nonce: randomBytes(32).toString('hex'),
      securityPolicy: 3,
      serverCertificateSha256: digest,
      identity: {
        kind: 'userPassword',
        username: 'bench-operator',
        password: secret,
      },
    });
    const reference = createHash('sha256').update(profile).digest('hex');
    const directory = resolve(gateway.directory, 'credentials/opcua');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(resolve(directory, `${reference}.json`), profile, {
      flag: 'wx',
      mode: 0o600,
    });
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_opcua',
    );
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="opcua"\nendpoint="${
          endpoint
        }"\ninterface="${
          process.platform === 'darwin' ? 'lo0' : 'lo'
        }"\nsource_ip="127.0.0.1"\n`,
      ),
    );
    const admin = await loginAdmin(request, gateway, password);
    const get = (uri: string) => api(request, gateway, admin, 'GET', uri);
    const post = (uri: string, data: unknown) =>
      api(request, gateway, admin, 'POST', uri, data);
    const [driver] = await get('/driver/list');
    for (const [uri, credentialRef, problem] of [
      ['urn:ng:wrong', reference, 'ua_endpoint_unavailable'],
      [serverUri, 'f'.repeat(64), 'ua_credential_unavailable'],
      [serverUri, reference, 'ua_server_trust'],
    ] as const) {
      const channel = channelCreateRequest({
        name: 'No activation',
        driverId: driver.id,
        status: 0,
        collectionType: 1,
        period: 500,
        reportType: 1,
        connectionPolicy: {
          connectTimeoutMs: 5000,
          readTimeoutMs: 5000,
          writeTimeoutMs: 3000,
        },
        driverConfig: {
          applicationName: 'Independent station client',
          applicationUri,
          url,
          serverUri: uri,
          securityPolicy: 3,
          securityMode: 3,
          auth: { kind: 'userPassword', credentialRef },
          trustedServerCerts: [der],
        },
      });
      const draft = await post('/commissioning/drafts', {
        protocol: 'opcua',
        request_id: randomUUID(),
        channel,
      });
      const root = `/commissioning/drafts/${draft.draft_id}`;
      const task = await post(`${root}/tasks`, {
        mode: 'connect',
        endpoint,
        expected_draft_rev: '1',
        duration_secs: 45,
      });
      const job = `/commissioning/tasks/${task.task_id}`;
      await expect
        .poll(async () => {
          const sessionProgress = await get(job);
          return sessionProgress.phase;
        })
        .toBe('connected');
      await post(`${job}/commands`, {
        operation: 'browse',
        parent: 'i=85',
        draft_id: draft.draft_id,
        expected_draft_rev: '1',
      });
      await expect
        .poll(
          async () => {
            const finalProgress = await get(job);
            return finalProgress.phase;
          },
          { timeout: 12_000 },
        )
        .toBe('failed');
      const outcome = await get(job);
      expect(outcome, JSON.stringify(outcome)).toMatchObject({
        entries: 0,
        browsed: false,
        problem,
      });
      const catalogDraft = await get(root);
      expect(catalogDraft.sources).toEqual([]);
    }
    expect(peer.records('getEndpoints')).toHaveLength(5);
    for (const event of [
      'login',
      'browse',
      'methodRequest',
      'writeValues',
      'readValues',
      'createItems',
    ])
      expect(peer.records(event)).toEqual([]);
    expect(await get('/channel/list')).toEqual([]);
    const transportLog = await readFile(
      resolve(gateway.directory, 'gateway.log'),
      'utf8',
    );
    expect(transportLog.includes(secret)).toBe(false);
  } finally {
    await peer.close();
  }
});
test('OPC UA typed Method validates the selected structure, enum and optional default before a single Call', async ({
  gateway,
  request,
  page,
}, testInfo) => {
  test.setTimeout(100_000);
  const { port, change, records, diagnostic, close } =
    await startBench('commissioningTyped');
  try {
    await expect
      .poll(() => records('ready').length, { timeout: 12_000 })
      .toBe(1);
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_opcua',
    );
    const endpoint = `127.0.0.1:${port}`;
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="opcua"\nendpoint="${
          endpoint
        }"\ninterface="${
          process.platform === 'darwin' ? 'lo0' : 'lo'
        }"\nsource_ip="127.0.0.1"\n`,
      ),
    );
    const admin = await loginAdmin(request, gateway, password);
    const post = (path: string, data?: unknown) =>
      api(request, gateway, admin, 'POST', path, data);
    const get = (path: string) => api(request, gateway, admin, 'GET', path);
    const [driver] = await get('/driver/list');
    const serverUri = 'urn:ng:typed-station';
    const name = 'Method station';
    const namespace = 'nsu=urn:ng:a4:physical-device;s=';
    const channel = channelCreateRequest({
      name,
      driverId: driver.id,
      status: 1,
      collectionType: 1,
      period: 500,
      reportType: 1,
      connectionPolicy: {
        connectTimeoutMs: 5000,
        readTimeoutMs: 5000,
        writeTimeoutMs: 6000,
      },
      driverConfig: {
        applicationName: 'Typed client',
        applicationUri: 'urn:ng:typed-client',
        serverUri,
        url: `opc.tcp://${endpoint}/`,
        auth: { kind: 'anonymous' },
        securityPolicy: 0,
        securityMode: 1,
      },
    });
    await publishFixture(request, gateway, admin, 'POST', '/channel', channel);
    const [installed] = await get('/channel/list');
    const channelId = installed.id;
    expect(await get(`/channel/${channelId}/sub-devices`)).toEqual([]);
    const draft = await post('/commissioning/drafts', {
      request_id: randomUUID(),
      protocol: 'opcua',
      channel_id: channelId,
      devices: [
        {
          name: 'Mixer',
          local_ref: 'mixer',
          device_type: 'Motion',
          driver_config: {},
        },
      ],
    });
    const root = `/commissioning/drafts/${draft.draft_id}`;
    const task = await post(`${root}/tasks`, {
      expected_draft_rev: '1',
      mode: 'connect',
      duration_secs: 60,
      endpoint,
    });
    const job = `/commissioning/tasks/${task.task_id}`;
    const ready = async () => {
      const state = await get(job);
      if (state.phase === 'failed')
        throw new Error(JSON.stringify({ state, peer: diagnostic() }));
      return state;
    };
    await expect
      .poll(ready)
      .toMatchObject({ phase: 'connected', browsed: false });
    const browse = async (parent: string, revision: number) => {
      await post(`${job}/commands`, {
        draft_id: draft.draft_id,
        expected_draft_rev: String(revision),
        operation: 'browse',
        parent,
      });
      await expect.poll(ready, { timeout: 15_000 }).toMatchObject({
        phase: 'connected',
        draft_rev: String(revision + 1),
        gaps: 0,
        browsed: true,
      });
      const state = await ready();
      return get(
        `${root}/entries?draft_rev=${state.draft_rev}&source_id=${
          state.source_id
        }`,
      );
    };
    const directory = await browse('i=85', 1);
    const variables = await ready();
    const first = directory.entries.find(
      (row: { label: string }) => row.label === 'First',
    );
    const methods = await browse(`${namespace}Mixer`, 2);
    const candidate = methods.entries.find(
      (v: { label: string }) => v.label === 'Adjust',
    );
    expect(candidate, JSON.stringify(methods).slice(0, 3000)).toMatchObject({
      writable: true,
      unavailable: null,
      purpose: 'action',
    });
    const signature = candidate.configuration.signature;
    expect(signature).toMatchObject({
      object_id: `${namespace}Mixer`,
      method_id: `${namespace}Mixer.Adjust`,
      inputs: [
        { name: 'request', data_type: null },
        { name: 'mode', data_type: 5 },
        { name: 'vector', value_rank: 1, dimensions: [3] },
        { name: 'bias', optional: true },
      ],
      defaults: [{ name: 'bias', value: 9 }],
    });
    expect(signature.types).toHaveLength(3);
    expect(signature.types).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'MotionPoint',
          definition: expect.objectContaining({
            kind: 'structure',
            optional_fields: false,
          }),
        }),
        expect.objectContaining({
          name: 'MotionRequest',
          definition: expect.objectContaining({
            kind: 'structure',
            optional_fields: true,
          }),
        }),
        expect.objectContaining({
          name: 'PumpMode',
          definition: {
            kind: 'enumeration',
            literals: [
              { name: 'Idle', value: 0 },
              { name: 'Run', value: 1 },
              { name: 'Service', value: 7 },
            ],
          },
        }),
      ]),
    );
    const listedDirectory = await ready();
    const methodSource = listedDirectory.source_id;
    await post(`${job}/stop`);
    await expect.poll(ready).toMatchObject({ phase: 'completed' });
    await post(`${root}/selections`, {
      expected_draft_rev: '3',
      source_id: variables.source_id,
      ordinals: [first.ordinal],
      intent: 'add',
      choice: { device_ref: 'mixer', key: 'readback' },
    });
    await post(`${root}/selections`, {
      expected_draft_rev: '4',
      source_id: methodSource,
      ordinals: [candidate.ordinal],
      intent: 'add',
      choice: {
        device_ref: 'mixer',
        key: 'adjust',
        access_mode: 1,
        write_binding: { effect: { kind: 'authority' }, output_limit: 4096 },
      },
    });
    const review = await post(`${root}/preview`, { expected_draft_rev: '5' });
    expect(review).toMatchObject({
      new_devices: 1,
      control_targets: 1,
      new_actions: 1,
      new_points: 1,
      can_publish: true,
    });
    const committed = await post('/commissioning/changes', {
      draft_id: draft.draft_id,
      draft_rev: '5',
      change_id: randomUUID(),
      preview_id: review.preview_id,
      preview_digest: review.preview_digest,
      confirmed_reconnect_channels: [],
    });
    expect(committed.channels[0]).toMatchObject({
      state: 'disabled',
      applied: '2',
    });
    await publishFixture(
      request,
      gateway,
      admin,
      'PUT',
      '/channel/change-status',
      { id: channelId, status: 0 },
    );
    const [device] = await get(`/channel/${channelId}/sub-devices`);
    const [action] = await get(`/action/by-device/${device.id}`);
    expect(action.target.signature).toEqual(signature);
    await expect.poll(() => records('readValues').length).toBeGreaterThan(0);
    const authorityId = randomUUID();
    const authority = await post('/control/authorities', {
      authorityId,
      label: 'Motion station',
    });
    await post(`/control/authorities/${authorityId}/verify`, {
      expectedRevision: authority.revision,
      reason: 'Local test',
      evidence: { port },
    });
    const installedConfiguration = await get(`/channel/detail/${channelId}`);
    const route = await api(
      request,
      gateway,
      admin,
      'PUT',
      `/control/routes/${device.id}`,
      {
        authorityId,
        channelId,
        expectedRevision: null,
        reason: 'Fixed local receiver',
        routeSnapshot: installedConfiguration.driver_config,
      },
    );
    await post(`/control/routes/${device.id}/verify`, {
      expectedRevision: route.revision,
      reason: 'Independent peer',
      evidence: { port, serverUri },
    });
    const submit = (input: unknown, key = randomUUID()) =>
      request.post(`${gateway.origin}/api/control/operations`, {
        headers: {
          Authorization: `Bearer ${admin}`,
          'X-Gateway-Contract': 'boot',
          Origin: gateway.origin,
        },
        data: {
          operation: 'action',
          target_id: action.id,
          expected_channel_id: channelId,
          expected_device_id: device.id,
          expected_configuration_revision: '3',
          timeout_ms: 7000,
          idempotency_key: key,
          input,
        },
      });
    const record = {
      Position: { Left: -10, Right: 25, Serial: '9007199254740993' },
      Samples: [1, 65_535],
    };
    const input = { request: record, mode: 7, vector: [1, 2, 3] };
    const count = records('browse').length;
    for (const rejected of [
      { ...input, mode: 2 },
      { ...input, vector: [4, 5, 6, 7] },
      { ...input, request: { ...record, Unexpected: 1 } },
      { ...input, request: { ...record, Label: 'oversized value' } },
      { ...input, request: { ...record, Position: { Left: -2 } } },
    ]) {
      const response = await submit(rejected);
      expect(response.status(), await response.text()).toBeGreaterThanOrEqual(
        400,
      );
    }
    expect(records('browse')).toHaveLength(count);
    expect(records('methodRequest')).toEqual([]);
    await enterWorkspace(page, gateway, password);
    await page.setViewportSize({ width: 1536, height: 1050 });
    await page.goto(
      `${gateway.origin}/#/maintenance/device-operations?channel_id=${
        channelId
      }&device_id=${device.id}&operation=action&target_id=${action.id}`,
    );
    await expect(page.getByTestId('manage-access')).toBeVisible();
    await page.getByLabel('request / Position / Left').fill('-10');
    await page.getByLabel('request / Position / Right').fill('25');
    await page
      .getByLabel('request / Position / Serial')
      .fill('9007199254740993');
    await page.getByLabel('request / Samples').fill('[1,65535]');
    await page.getByLabel('mode', { exact: false }).click();
    await selectOption(page, 'Service · 7');
    await page.getByLabel('vector').fill('[1,2,3]');
    await expect(page.getByText('省略参数的服务端默认值')).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath('structured-method.png'),
    });
    await page
      .getByRole('button', { name: '执行设备操作', exact: true })
      .click();
    expect(
      JSON.parse(await page.getByTestId('confirmed-control-input').innerText()),
    ).toEqual(input);
    expect(records('browse')).toHaveLength(count);
    expect(records('methodRequest')).toEqual([]);
    const responseReady = page.waitForResponse(
      (r) =>
        r.url().endsWith('/control/operations') &&
        r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: '确认执行', exact: true }).click();
    const submitted = await responseReady;
    expect(submitted.status(), await submitted.text()).toBe(200);
    const submittedInput = submitted.request().postDataJSON();
    const run = async (
      input: unknown,
      existing?: { body: unknown; id: string },
    ) => {
      const key = randomUUID();
      const accepted = existing
        ? { operation_id: existing.id }
        : await (async () => {
            const response = await submit(input, key);
            expect(response.status(), await response.text()).toBe(200);
            const firstResponse = await response.json();
            return firstResponse.data;
          })();
      const poll = () => get(`/control/operations/${accepted.operation_id}`);
      await expect
        .poll(
          async () => {
            const value = await poll();
            if (
              [
                'failedBeforeDispatch',
                'indeterminate',
                'protocolRejected',
              ].includes(value.operation.state)
            ) {
              throw new Error(
                JSON.stringify({ value, peer: diagnostic() }).slice(-3600),
              );
            }
            return value.operation.state;
          },
          { timeout: 12_000 },
        )
        .toBe('protocolSucceeded');
      const completed = await poll();
      const replay = existing
        ? await request.post(`${gateway.origin}/api/control/operations`, {
            headers: {
              Authorization: `Bearer ${admin}`,
              'X-Gateway-Contract': 'boot',
              Origin: gateway.origin,
            },
            data: existing.body,
          })
        : await submit(input, key);
      const replayResponse = await replay.json();
      expect(replayResponse.data.operation_id).toBe(accepted.operation_id);
      return completed.events.find(
        (e: { evidence?: { response?: unknown } }) => e.evidence?.response,
      )?.evidence?.response.outputs;
    };
    const submissionBody = await submitted.json();
    expect(
      await run(input, {
        id: submissionBody.data.operation_id,
        body: submittedInput,
      }),
    ).toMatchObject([
      { name: 'echo', value: record },
      { name: 'accepted', value: 7 },
      { name: 'result', value: [10, 11, 12] },
    ]);
    const supplied = {
      request: { ...record, Label: 'aux' },
      mode: 1,
      vector: [0, -2],
      bias: 4,
    };
    expect(await run(supplied)).toMatchObject([
      { name: 'echo', value: supplied.request },
      { name: 'accepted', value: 1 },
      { name: 'result', value: [4, 2] },
    ]);
    expect(records('typedEffect')).toMatchObject([
      {
        mode: 7,
        serial: '9007199254740993',
        label: null,
        supplied: false,
        bias: 9,
      },
      {
        mode: 1,
        serial: '9007199254740993',
        label: 'aux',
        supplied: true,
        bias: 4,
      },
    ]);
    expect(change()).toBe(true);
    await expect.poll(() => records('reordered').length).toBe(1);
    const drift = await submit(input);
    expect(drift.status(), await drift.text()).toBe(200);
    const driftBody = await drift.json();
    const id = driftBody.data.operation_id;
    await expect
      .poll(async () => {
        const checkedStatus = await get(`/control/operations/${id}`);
        return checkedStatus.operation.state;
      })
      .toBe('failedBeforeDispatch');
    expect(records('methodRequest')).toHaveLength(2);
    expect(records('typedEffect')).toHaveLength(2);
    expect(records('browse').flatMap((v) => v.nodes)).not.toContain('i=90');
    expect(records('writeValues')).toEqual([]);
    expect(records('createItems')).toEqual([]);
  } finally {
    await close();
  }
});
test('OPC UA adds the first device to an existing channel and a passive window never recreates its subscription', async ({
  page: browser,
  request,
  gateway,
}, testInfo) => {
  test.setTimeout(75_000);
  const station = await startBench('commissioningChannel');
  const { port, records } = station;
  const endpoint = `127.0.0.1:${port}`;
  try {
    await expect.poll(() => records('ready').length).toBe(1);
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_opcua',
    );
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="opcua"\nendpoint="${endpoint}"\nsource_ip="127.0.0.1"\ninterface="${process.platform === 'darwin' ? 'lo0' : 'lo'}"\n`,
      ),
    );
    const admin = await loginAdmin(request, gateway, password);
    const get = (path: string) => api(request, gateway, admin, 'GET', path);
    const post = (path: string, data?: unknown) =>
      api(request, gateway, admin, 'POST', path, data);
    const [driver] = await get('/driver/list');
    const configuration = channelCreateRequest({
      name: 'Empty station',
      driverId: driver.id,
      status: 1,
      collectionType: 0,
      period: null,
      reportType: 1,
      connectionPolicy: {
        connectTimeoutMs: 5000,
        readTimeoutMs: 3000,
        writeTimeoutMs: 3000,
      },
      driverConfig: {
        applicationName: 'Isolated commissioning client',
        applicationUri: 'urn:ng:channel:commissioner',
        serverUri: 'urn:ng:new-channel',
        url: `opc.tcp://${endpoint}/`,
        auth: { kind: 'anonymous' },
        securityPolicy: 0,
        securityMode: 1,
        samplingIntervalMs: 75,
        publishingIntervalMs: 250,
        monitoredQueueSize: 4,
        discardOldest: true,
        subscribeBatchSize: 4,
        sessionTimeout: 15_000,
        keepAliveInterval: 1500,
        maxPendingPublishRequests: 2,
      },
    });
    await publishFixture(
      request,
      gateway,
      admin,
      'POST',
      '/channel',
      configuration,
    );
    const [channel] = await get('/channel/list');
    const members = `/channel/${channel.id}/sub-devices`;
    expect(await get(members)).toEqual([]);
    expect(records('getEndpoints')).toEqual([]);
    const draft = await post('/commissioning/drafts', {
      request_id: randomUUID(),
      protocol: 'opcua',
      channel_id: channel.id,
      devices: [],
    });
    const root = `/commissioning/drafts/${draft.draft_id}`;
    const begin = {
      mode: 'connect',
      endpoint,
      duration_secs: 45,
      expected_draft_rev: '1',
    };
    const connect = await post(`${root}/tasks`, begin);
    const task = `/commissioning/tasks/${connect.task_id}`;
    const progress = () => get(task);
    await expect
      .poll(progress, { timeout: 12_000 })
      .toMatchObject({ phase: 'connected', services: true, directory: true });
    await post(`${task}/commands`, {
      draft_id: draft.draft_id,
      expected_draft_rev: '1',
      operation: 'services',
    });
    await expect
      .poll(progress)
      .toMatchObject({ phase: 'connected', draft_rev: '2' });
    await post(`${task}/commands`, {
      draft_id: draft.draft_id,
      expected_draft_rev: '2',
      operation: 'browse',
      parent: 'i=85',
    });
    await expect
      .poll(progress, { timeout: 15_000 })
      .toMatchObject({ phase: 'connected', draft_rev: '3' });
    const directory = await progress();
    const rows = await get(
      `${root}/entries?draft_rev=3&source_id=${directory.source_id}`,
    );
    const first = rows.entries.find(
      (row: { label: string }) => row.label === 'First',
    );
    expect(first).toMatchObject({
      native_id: 'nsu=urn:ng:a4:physical-device;s=First',
      sample: null,
    });
    const attributes = records('readAttributes').flatMap(
      (event) => event.items,
    );
    for (const name of ['First', 'Second']) {
      expect(
        attributes
          .filter((a: [string, number]) => a[0] === `ns=2;s=${name}`)
          .map((a: [string, number]) => a[1])
          .toSorted(),
      ).toEqual([14, 15, 16, 17, 18, 19]);
    }
    await post(`${task}/stop`);
    await expect.poll(progress).toMatchObject({ phase: 'completed' });
    expect(await get(members)).toEqual([]);
    for (const event of [
      'createItems',
      'readValues',
      'writeValues',
      'methodRequest',
    ])
      expect(records(event)).toEqual([]);
    await api(request, gateway, admin, 'PATCH', root, {
      expected_draft_rev: '3',
      devices: [
        {
          local_ref: 'panel',
          name: 'Original panel',
          device_type: 'OPC UA',
          driver_config: {},
        },
      ],
    });
    await post(`${root}/selections`, {
      expected_draft_rev: '4',
      intent: 'add',
      source_id: directory.source_id,
      ordinals: [first.ordinal],
      choice: { device_ref: 'panel', key: 'relay', access_mode: 0 },
    });
    const review = await post(`${root}/preview`, { expected_draft_rev: '5' });
    expect(review).toMatchObject({
      can_publish: true,
      activation: 'disabled',
      new_devices: 1,
      new_points: 1,
      control_targets: 0,
      reconnect_channels: [],
    });
    await post('/commissioning/changes', {
      change_id: randomUUID(),
      draft_id: draft.draft_id,
      draft_rev: '5',
      preview_id: review.preview_id,
      preview_digest: review.preview_digest,
      confirmed_reconnect_channels: [],
    });
    const [device] = await get(members);
    await publishFixture(
      request,
      gateway,
      admin,
      'PUT',
      '/channel/change-status',
      { id: channel.id, status: 0 },
    );
    await expect
      .poll(() => records('createdItems').length, { timeout: 15_000 })
      .toBe(1);
    await expect
      .poll(() =>
        records('publishAcknowledgements').some(
          (row) => row.expectedResultCount > 0,
        ),
      )
      .toBe(true);
    expect(records('createItems')).toMatchObject([{ nodes: ['ns=2;s=First'] }]);
    expect(records('requestedPublishing')).toMatchObject([{ interval: 250 }]);
    const negotiated = records('negotiatedItem');
    expect(negotiated).toMatchObject([
      {
        node: 'ns=2;s=First',
        requestedSampling: 75,
        requestedQueue: 4,
        discardOldest: true,
        publishing: 250,
        sampling: 250,
        queue: 4,
      },
    ]);
    const { subscription, handle } = negotiated[0];
    const initial = {
      subscription,
      handle,
      type: 'Int32',
      status: 0,
      sequence: 1,
      value: 7,
    };
    expect(records('samplePublished')).toMatchObject([initial]);
    const scope = {
      request_id: randomUUID(),
      protocol: 'opcua',
      channel_id: channel.id,
      device_id: device.id,
      devices: [
        {
          device_id: device.id,
          local_ref: 'panel',
          name: device.device_name,
          device_type: device.device_type,
          driver_config: {},
        },
      ],
    };
    const active = await post('/commissioning/drafts', scope);
    const current = `/commissioning/drafts/${active.draft_id}`;
    const events = [
      'getEndpoints',
      'findServers',
      'readValues',
      'readAttributes',
      'browse',
      'createItems',
      'writeValues',
      'methodRequest',
      'ready',
    ];
    const count = () =>
      Object.fromEntries(events.map((name) => [name, records(name).length]));
    const before = count();
    const refused = await request.post(
      `${gateway.origin}/api${current}/tasks`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${admin}`,
          Origin: gateway.origin,
        },
        data: begin,
      },
    );
    expect(refused.status(), await refused.text()).toBe(403);
    const session = await post(`${current}/tasks`, {
      mode: 'observe',
      duration_secs: 15,
      expected_draft_rev: '1',
    });
    const window = `/commissioning/tasks/${session.task_id}`;
    await expect.poll(() => get(window)).toMatchObject({ phase: 'observing' });
    expect(station.change()).toBe(true);
    await expect
      .poll(() => records('externalChange'))
      .toMatchObject([{ value: 1234 }]);
    await expect
      .poll(() => records('sampleAcknowledged'))
      .toMatchObject(
        [1, 2].map((sequence) => ({
          sequence,
          subscription,
          status: 0,
          retired: true,
        })),
      );
    expect(records('samplePublished')).toMatchObject([
      initial,
      { ...initial, sequence: 2, value: 1234 },
    ]);
    const [firstValue, updated] = records('samplePublished');
    expect(Date.parse(updated.source)).toBeGreaterThan(
      Date.parse(firstValue.source),
    );
    await expect.poll(() => get(window)).toMatchObject({ entries: 1, gaps: 0 });
    await post(`${window}/stop`);
    await expect
      .poll(() => get(window))
      .toMatchObject({ phase: 'completed', draft_rev: '2', gaps: 0 });
    const seen = await get(window);
    const page = await get(
      `${current}/entries?draft_rev=2&source_id=${seen.source_id}`,
    );
    expect(page.entries).toMatchObject([
      {
        key: 'relay',
        writable: false,
        sample: {
          value: 1234,
          value_present: true,
          quality: {
            validity: 'good',
            test: null,
            raw: {
              protocol: 'opcua-status-code',
              bit_len: 32,
              bytes: [0, 0, 0, 0],
            },
          },
          acquisition: {
            kind: 'opcua_subscription',
            requested_sampling_ms: 75,
            requested_publishing_ms: 250,
            requested_queue_size: 4,
            discard_oldest: true,
            revised_sampling_ms: negotiated[0].sampling,
            revised_publishing_ms: negotiated[0].publishing,
            revised_queue_size: negotiated[0].queue,
          },
        },
        configuration: { installedDeviceId: device.id },
      },
    ]);
    expect(page.entries[0].configuration).not.toHaveProperty('sampling');
    expect(count()).toEqual(before);
    await enterWorkspace(browser, gateway, password);
    const unexpected: string[] = [];
    browser.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (
        r.method() !== 'GET' &&
        (path.startsWith('/api/commissioning/') ||
          path.startsWith('/api/control/'))
      )
        unexpected.push(`${r.method()} ${path}`);
    });
    await browser.getByTestId(`draft-${active.draft_id}`).click();
    await browser.getByTestId('step-selection').click();
    for (const restore of [false, true]) {
      if (restore) await browser.reload();
      const sample = browser.getByTestId('observed-sample');
      await expect(sample).toContainText('OPC UA 订阅');
      await expect(sample).toContainText('良好');
      await expect(
        sample.getByTestId('sampling-rate').getByRole('cell'),
      ).toHaveText(['75 ms', `${negotiated[0].sampling} ms`]);
      await expect(
        sample.getByTestId('publishing-rate').getByRole('cell'),
      ).toHaveText(['250 ms', `${negotiated[0].publishing} ms`]);
      await expect(
        sample.getByTestId('monitored-queue').getByRole('cell'),
      ).toHaveText(['4', String(negotiated[0].queue)]);
      await expect(sample).toContainText('队列满时丢弃最早一条通知');
      await expect(sample).toContainText('请核对是否满足采集要求');
      await expect(browser.getByTestId('candidate-table')).toContainText(
        '1234',
      );
    }
    expect(unexpected).toEqual([]);
    expect(count()).toEqual(before);
    expect(records('samplePublished')).toHaveLength(2);
    expect(records('sampleAcknowledged')).toHaveLength(2);
    expect(records('readValues')).toEqual([]);
    const resumedChannel = await get(`/channel/detail/${channel.id}`);
    expect(resumedChannel.configuration).toMatchObject({
      state: 'active',
      desired_revision: '3',
      applied_revision: '3',
    });
    await writeFile(
      testInfo.outputPath('passive-observation.json'),
      JSON.stringify({
        before,
        after: count(),
        original: page.entries[0],
        negotiated,
        published: records('samplePublished'),
        acknowledged: records('sampleAcknowledged'),
      }),
    );
  } finally {
    await station.close();
  }
});
