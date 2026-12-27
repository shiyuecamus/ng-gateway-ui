import type { APIRequestContext, Page } from '@playwright/test';
import type { ChildProcess } from 'node:child_process';

import type { Gateway } from './gateway';

import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  addDevice,
  confirmPopover,
  enterWorkspace,
} from './commissioning-workspace';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  publishFixture,
  test,
} from './gateway';
import { probeReference } from './reference-peer';

const peerBinary = process.env.NG_IEC104_INTERROGATION_PEER_BIN;
const capability = 'ng:southward:iec104:interrogation:boot';
test.skip(
  !peerBinary,
  'Requires the freshly source-pinned threadless lib60870 interrogation peer',
);

async function startPeer(
  silent: boolean,
  commissioning: 'supplement' | boolean = false,
) {
  if (!peerBinary) throw new Error('Missing interrogation peer');
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('No peer port');
  const port = address.port;
  listener.close();
  await once(listener, 'close');
  const args = [String(port), commissioning === 'supplement' ? '100' : '65543'];
  if (silent) args.push('silent');
  if (commissioning)
    args.push(commissioning === 'supplement' ? 'supplement' : 'commissioning');
  const child = spawn(peerBinary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (data: Buffer) => {
    output += data.toString();
  });
  child.stderr.on('data', (data: Buffer) => {
    output += data.toString();
  });
  await expect.poll(() => output, { timeout: 5000 }).toContain('ready');
  return { child, port, output: () => output };
}

async function stopPeer(child: ChildProcess) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    const timer = new AbortController();
    try {
      await Promise.race([
        exited,
        delay(5000, undefined, { signal: timer.signal }).then(async () => {
          child.kill('SIGKILL');
          await exited;
          throw new Error('Interrogation peer did not join');
        }),
      ]);
    } finally {
      timer.abort();
    }
  }
  expect(child.exitCode).toBe(0);
}

async function login(page: Page, gateway: Gateway, password: string) {
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);
}

test('IEC104 commissioning isolates station interrogation and freezes a real source without installing a channel', async ({
  gateway,
  request,
}) => {
  const station = await startPeer(false, true);
  try {
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec104',
    );
    const [driver] = await api(request, gateway, token, 'GET', '/driver/list');
    const endpoint = `127.0.0.1:${station.port}`;
    const channel = channelCreateRequest({
      name: 'Test station',
      driverId: driver.id,
      status: 1,
      collectionType: 0,
      period: null,
      reportType: 0,
      connectionPolicy: {
        connectTimeoutMs: 3000,
        readTimeoutMs: 5000,
        writeTimeoutMs: 3000,
      },
      driverConfig: {
        host: '127.0.0.1',
        port: station.port,
        autoStartupGeneralInterrogation: true,
        autoStartupCounterInterrogation: true,
      },
    });
    const draft = await api(
      request,
      gateway,
      token,
      'POST',
      '/commissioning/drafts',
      {
        request_id: randomUUID(),
        protocol: 'iec104',
        channel,
        devices: [
          {
            local_ref: 'rtu',
            name: 'RTU',
            device_type: 'station',
            driver_config: { ca: 4660 },
          },
        ],
      },
    );
    const root = `/commissioning/drafts/${draft.draft_id}`;
    const begin = {
      expected_draft_rev: '1',
      mode: 'connect',
      endpoint,
      duration_secs: 45,
    };
    const refused = await request.post(`${gateway.origin}/api${root}/tasks`, {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
        Origin: gateway.origin,
      },
      data: begin,
    });
    expect(refused.status(), await refused.text()).toBe(403);
    expect(station.output()).not.toContain('ASSOCIATION');
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="iec104"\nendpoint="${endpoint}"\nsource_ip="127.0.0.1"\ninterface="${process.platform === 'darwin' ? 'lo0' : 'lo'}"\n`,
      ),
    );
    const admin = await loginAdmin(request, gateway, password);
    const started = await api(
      request,
      gateway,
      admin,
      'POST',
      `${root}/tasks`,
      begin,
    );
    const job = `/commissioning/tasks/${started.task_id}`;
    const progress = async () => api(request, gateway, admin, 'GET', job);
    await expect
      .poll(async () => {
        const view = await progress();
        return ['connecting', 'preparing'].includes(view.phase)
          ? view.phase
          : view;
      })
      .toMatchObject({ phase: 'connected', interrogation: true });
    expect(station.output()).not.toContain('GI_REQUEST');
    expect(station.output()).not.toContain('CI_REQUEST');
    await api(request, gateway, admin, 'POST', `${job}/commands`, {
      draft_id: draft.draft_id,
      expected_draft_rev: '1',
      operation: 'general',
      ca: 4660,
      qualifier: 20,
    });
    await expect.poll(() => station.output()).toContain('GI_HELD');
    expect(station.child.kill('SIGUSR2')).toBe(true);
    await expect.poll(() => station.output()).toContain('STATION:4660:65553:3');
    expect(station.child.kill('SIGUSR1')).toBe(true);
    await expect.poll(progress).toMatchObject({
      phase: 'connected',
      entries: 2,
      draft_rev: '2',
      gaps: 0,
    });
    const result = await progress();
    const page = await api(
      request,
      gateway,
      admin,
      'GET',
      `${root}/entries?draft_rev=2&source_id=${result.source_id}`,
    );
    expect(
      page.entries.map((entry: { native_id: string }) => entry.native_id),
    ).toEqual(['4660:65543:1', '4660:65544:1']);
    for (const entry of page.entries) {
      expect(entry.sample).toMatchObject({
        value: true,
        value_present: true,
        acquisition: {
          kind: 'iec104',
          cause: 20,
          originator: 0,
          negative: false,
        },
        quality: {
          validity: 'good',
          test: false,
          raw: { protocol: 'iec104-siq', bit_len: 8, bytes: [1] },
        },
      });
    }
    expect(
      page.entries.every((entry: { writable: boolean }) => !entry.writable),
    ).toBe(true);
    const report = await api(request, gateway, admin, 'GET', root);
    expect(report.sources[0].interrogation).toMatchObject({
      ca: 4660,
      counter: false,
      qualifier: 20,
      completed: true,
    });
    expect(report.sources[0].interrogation.acceptance[0]).toBe(7);
    expect(report.sources[0].interrogation.termination[0]).toBe(10);
    const counter = {
      draft_id: draft.draft_id,
      expected_draft_rev: '2',
      operation: 'counter',
      ca: 4660,
      qualifier: 5,
    };
    for (const qualifier of [69, 133, 197]) {
      const blocked = await request.post(
        `${gateway.origin}/api${job}/commands`,
        {
          headers: {
            'X-Gateway-Contract': 'boot',
            Authorization: `Bearer ${admin}`,
            Origin: gateway.origin,
          },
          data: { ...counter, qualifier },
        },
      );
      expect(blocked.status(), await blocked.text()).toBe(422);
    }
    expect(station.output()).not.toContain('CI_REQUEST');
    await api(request, gateway, admin, 'POST', `${job}/commands`, counter);
    await expect.poll(progress).toMatchObject({
      phase: 'connected',
      entries: 0,
      detail: 'interrogation_rejected',
      draft_rev: '3',
    });
    const rejected = await api(request, gateway, admin, 'GET', root);
    const negative = rejected.sources.find(
      (s: { entries: number }) => s.entries === 0,
    );
    expect(negative).toMatchObject({
      complete: false,
      reason: 'interrogation_rejected',
      interrogation: {
        completed: false,
        acceptance: null,
        counter: true,
        qualifier: 5,
      },
    });
    expect(negative.interrogation.termination[0]).toBe(71);
    expect(station.output().match(/CI_REQUEST:5:READ_ONLY/g)).toHaveLength(1);
    const guarded = (path: string, data: unknown) =>
      request.post(`${gateway.origin}/api${path}`, {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${admin}`,
          Origin: gateway.origin,
        },
        data,
      });
    const activeChannel = { ...channel, status: 0 };
    const concurrent = await guarded(
      `/channel?request_id=${randomUUID()}&expected=new`,
      activeChannel,
    );
    expect(concurrent.status(), await concurrent.text()).toBe(409);
    expect(await concurrent.text()).toContain('stop the isolated connection');
    await api(request, gateway, admin, 'POST', `${job}/stop`);
    await expect
      .poll(async () => {
        const taskState = await progress();
        return taskState.phase;
      })
      .toMatch(/^(completed|cancelled)$/);
    expect(station.output().match(/GI_REQUEST:20:OK/g)).toHaveLength(1);
    expect(station.output().match(/ASSOCIATION:/g)).toHaveLength(1);
    expect(await api(request, gateway, admin, 'GET', '/channel/list')).toEqual(
      [],
    );
    await publishFixture(
      request,
      gateway,
      admin,
      'POST',
      '/channel',
      activeChannel,
    );
    await expect.poll(() => associationCount(station.output())).toBe(2);
    // An empty draft cannot bypass production policy by repeating an allowed address.
    const again = await guarded(`${root}/tasks`, {
      ...begin,
      expected_draft_rev: '3',
    });
    expect(again.status(), await again.text()).toBe(403);
    const [installed] = await api(
      request,
      gateway,
      admin,
      'GET',
      '/channel/list',
    );
    await publishFixture(
      request,
      gateway,
      admin,
      'PUT',
      '/channel/change-status',
      { id: installed.id, status: 1 },
    );
    const former = await guarded(`${root}/tasks`, {
      ...begin,
      expected_draft_rev: '3',
    });
    expect(former.status(), await former.text()).toBe(403);
    expect(associationCount(station.output())).toBe(2);
  } finally {
    await stopPeer(station.child);
  }
});

type StationReader = { bind: string; namespace: string; url: string };
async function stationReader(): Promise<StationReader> {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const address = socket.address();
  socket.close();
  await once(socket, 'close');
  if (!address || typeof address === 'string')
    throw new Error('Missing local station reader endpoint');
  const bind = `127.0.0.1:${address.port}`;
  return {
    bind,
    url: `opc.tcp://${bind}/`,
    namespace: 'urn:ng:commissioning:points',
  };
}

async function checkRecipient(reader: StationReader, ioa: 101 | 110) {
  const path = `iec104-read-supplement-gi/Independent interrogation RTU/supplement_${ioa}`;
  const outcome = await probeReference(
    'opcua-control',
    process.env.NG_CONTROL_OPCUA_PYTHON ?? '',
    resolve(import.meta.dirname, 'fixtures/opcua_time_probe.py'),
    [reader.url, reader.namespace, path, `commission-station${ioa}`],
  );
  expect(JSON.parse(outcome.stdout)).toMatchObject({
    node: path,
    namespace: reader.namespace,
    status: [0, 0, 0],
    values: [true, 1, 1],
  });
}

async function configure(
  request: APIRequestContext,
  gateway: Gateway,
  port: number,
  scenario: string,
  reader?: StationReader,
) {
  const { token, password } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_iec104',
  );
  const drivers = await api(request, gateway, token, 'GET', '/driver/list');
  const driver = drivers.find(
    (entry: { driverType: string }) => entry.driverType === 'iec104',
  );
  expect(driver).toBeTruthy();
  const name = `iec104-read-${scenario}`;
  const supplement = scenario.startsWith('supplement');
  await publishFixture(
    request,
    gateway,
    token,
    'POST',
    '/channel',
    channelCreateRequest({
      name,
      driverId: driver.id,
      status: 1,
      collectionType: 0,
      period: null,
      reportType: 0,
      connectionPolicy: {
        connectTimeoutMs: 3000,
        readTimeoutMs: 15_000,
        writeTimeoutMs: 1000,
      },
      driverConfig: {
        host: '127.0.0.1',
        port,
        t0Ms: 3000,
        t1Ms: 1500,
        t2Ms: 500,
        t3Ms: 5000,
        autoStartupGeneralInterrogation: ![
          'operator',
          'supplement-passive',
        ].includes(scenario),
        autoStartupCounterInterrogation: scenario === 'background',
        periodicGiIntervalSecs: scenario === 'background' ? 1 : 0,
        periodicCiIntervalSecs: 0,
        dataSilenceTimeoutSecs: scenario === 'silent' ? 1 : 0,
        interrogationQoi: 20,
        counterGroup: 5,
        interrogationParallelism: 4,
      },
    }),
  );
  const channels = await api(request, gateway, token, 'GET', '/channel/list');
  const channel = channels.find(
    (entry: { name: string }) => entry.name === name,
  );
  expect(channel).toBeTruthy();
  const deviceName = 'Independent interrogation RTU';
  await publishFixture(request, gateway, token, 'POST', '/device', {
    channel_id: channel.id,
    device_name: deviceName,
    device_type: 'independent-peer',
    driver_config: { ca: 0x12_34 },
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
  await publishFixture(request, gateway, token, 'POST', '/point', {
    ...base,
    name: 'Read service pulse',
    key: 'service-pulse',
    data_type: 0,
    access_mode: 0,
    driver_config: { ioa: supplement ? 100 : 65_559, typeId: 1 },
  });
  if (!supplement)
    await publishFixture(request, gateway, token, 'POST', '/point', {
      ...base,
      name: 'Concurrent normalized control',
      key: 'concurrent-control',
      data_type: 10,
      access_mode: 2,
      driver_config: {
        ioa: 99,
        typeId: 9,
        write: { ioa: 65_543, typeId: 48, controlMode: 'direct' },
      },
    });
  if (reader) {
    await installNativeArtifact(
      request,
      gateway,
      token,
      'plugin',
      'ng_plugin_opcua_server',
    );
    const [plugin] = await api(request, gateway, token, 'GET', '/plugin/list');
    await api(request, gateway, token, 'POST', '/northward-app', {
      pluginId: plugin.id,
      name: 'Station reader',
      config: {
        bind_addr: reader.bind,
        advertised_endpoints: [reader.url],
        application_uri: 'urn:ng:commissioning:station',
        product_uri: 'urn:ng:commissioning:station-product',
        namespace_uri: reader.namespace,
        trusted_client_certs: [],
        allow_no_security_endpoint: true,
        drop_policy: 'discard_oldest',
      },
      retryPolicy: {},
      queuePolicy: {
        latestCapacity: 1024,
        latestMaxBytes: 4_194_304,
        deliveryMaxInFlight: 4,
        deliveryMaxPayloadBytes: 65_536,
        deliveryTimeoutMs: 5000,
        deliveryRetryMs: 1000,
      },
    });
    const [app] = await api(
      request,
      gateway,
      token,
      'GET',
      '/northward-app/list',
    );
    expect(app.id).toBe(1);
    await api(request, gateway, token, 'POST', '/northward-sub', {
      app_id: app.id,
      all_devices: false,
      device_ids: [device.id],
      priority: 0,
    });
    await expect
      .poll(async () => {
        const northwardApps = await api(
          request,
          gateway,
          token,
          'GET',
          '/northward-app/list',
        );
        return northwardApps[0].connection_state?.phase;
      })
      .toBe('Connected');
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
          detail.configuration?.applied_revision ===
            detail.configuration?.desired_revision &&
          detail.connection_state?.phase === 'Connected'
        );
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  const detail = await api(
    request,
    gateway,
    token,
    'GET',
    `/channel/detail/${channel.id}`,
  );
  const points = await api(request, gateway, token, 'GET', '/point/list');
  const control = points.find(
    (entry: { key: string }) => entry.key === 'concurrent-control',
  );
  const headers = {
    'X-Gateway-Contract': 'boot',
    Authorization: `Bearer ${token}`,
    Origin: gateway.origin,
  };
  const inventoryResponse = await request.get(
    `${gateway.origin}/api/channel/${channel.id}/capabilities`,
    { headers },
  );
  expect(inventoryResponse.status()).toBe(200);
  const inventory = await inventoryResponse.json();
  expect(
    inventory.definitions.some(
      (entry: { id: string }) => entry.id === capability,
    ),
  ).toBe(false);
  expect(inventory.configurationRevision).toBe(
    detail.configuration.applied_revision,
  );
  return {
    token,
    password,
    channel,
    device,
    detail,
    control,
    inventory,
    headers,
  };
}

async function invoke(
  request: APIRequestContext,
  gateway: Gateway,
  channelId: number,
  revision: string,
  payload: unknown,
  token?: string,
) {
  const headers: Record<string, string> = {
    'X-Gateway-Contract': 'boot',
    'X-Gateway-Configuration-Revision': revision,
    Origin: gateway.origin,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return request.post(
    `${gateway.origin}/api/channel/${channelId}/capabilities/${encodeURIComponent(capability)}`,
    { headers, data: payload },
  );
}

function currentAssociation(output: string) {
  return output.slice(output.lastIndexOf('ASSOCIATION:'));
}

function associationCount(output: string) {
  return output.split('ASSOCIATION:').length - 1;
}

for (const scenario of ['background', 'operator', 'silent'] as const) {
  test(`IEC104 ${scenario} interrogation keeps source and authority semantics`, async ({
    gateway,
    request,
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const peer = await startPeer(
      scenario === 'silent',
      scenario === 'operator',
    );
    try {
      const lab = await configure(request, gateway, peer.port, scenario);
      if (scenario === 'silent') {
        await expect
          .poll(
            () => currentAssociation(peer.output()).split('SYSTEM_ONLY').length,
          )
          .toBeGreaterThan(2);
        const baselineAssociations = associationCount(peer.output());
        await expect
          .poll(
            async () => readFile(`${gateway.directory}/gateway.log`, 'utf8'),
            { timeout: 15_000 },
          )
          .toContain('qualified process-data silence; requesting reconnect');
        await expect
          .poll(() => associationCount(peer.output()), { timeout: 15_000 })
          .toBeGreaterThan(baselineAssociations);
        expect(peer.output()).toContain('SYSTEM_ONLY');
        expect(peer.output()).not.toContain(':PROCESS');
        const detail = await api(
          request,
          gateway,
          lab.token,
          'GET',
          `/channel/detail/${lab.channel.id}`,
        );
        const sourceLog = await readFile(
          `${gateway.directory}/gateway.log`,
          'utf8',
        );
        const silenceEvents = sourceLog
          .split('\n')
          .filter((line) =>
            line.includes(
              'qualified process-data silence; requesting reconnect',
            ),
          );
        expect(silenceEvents.length).toBeGreaterThan(0);
        await writeFile(
          testInfo.outputPath('system-traffic-silence.json'),
          JSON.stringify(
            {
              detail,
              baselineAssociations,
              silenceEvents,
              associationsAfterSilence: associationCount(peer.output()),
            },
            null,
            2,
          ),
        );
        return;
      }
      await login(page, gateway, lab.password);
      if (scenario === 'background') {
        await expect.poll(() => peer.output()).toContain('GI_HELD');
        const activeAssociation = associationCount(peer.output());
        const frames: string[] = [];
        page.on('websocket', (socket) =>
          socket.on('framereceived', ({ payload }) => {
            if (
              typeof payload === 'string' &&
              payload.includes('service-pulse')
            )
              frames.push(payload);
          }),
        );
        await page.goto(`${gateway.origin}/#/maintenance/monitor`);
        await page.getByRole('combobox').nth(0).press('ArrowDown');
        await page
          .locator('.ant-select-dropdown:visible')
          .getByText(lab.channel.name, { exact: true })
          .click();
        await page.getByRole('combobox').nth(1).press('ArrowDown');
        await page
          .locator('.ant-select-dropdown:visible')
          .getByText(lab.device.device_name, { exact: true })
          .click();
        const row = page
          .locator('tr')
          .filter({ has: page.getByText('service-pulse', { exact: true }) });
        await expect(row.getByText('当前', { exact: true })).toBeVisible();
        await expect
          .poll(() => frames.length, { timeout: 5000 })
          .toBeGreaterThan(1);
        expect(peer.output()).not.toContain('GI_COMPLETED');
        expect(associationCount(peer.output())).toBe(activeAssociation);
        expect(
          currentAssociation(peer.output()).split('GI_REQUEST:20:OK'),
        ).toHaveLength(2);
        const authorityId = randomUUID();
        const authority = await api(
          request,
          gateway,
          lab.token,
          'POST',
          '/control/authorities',
          { authorityId, label: 'Independent held-GI controller' },
        );
        await api(
          request,
          gateway,
          lab.token,
          'POST',
          `/control/authorities/${authorityId}/verify`,
          {
            expectedRevision: authority.revision,
            reason: 'Owned independent peer has no physical outputs',
            evidence: { port: peer.port },
          },
        );
        const route = await api(
          request,
          gateway,
          lab.token,
          'PUT',
          `/control/routes/${lab.device.id}`,
          {
            authorityId,
            channelId: lab.channel.id,
            expectedRevision: null,
            reason: 'Exact CA and normalized object',
            routeSnapshot: { ca: 0x12_34, ioa: 65_543, port: peer.port },
          },
        );
        await api(
          request,
          gateway,
          lab.token,
          'POST',
          `/control/routes/${lab.device.id}/verify`,
          {
            expectedRevision: route.revision,
            reason: 'Pinned public peer decodes native request',
            evidence: { commit: '7a388e3e133999e1ca77ba7521d55d074b7cd2bc' },
          },
        );
        const receipt = await api(
          request,
          gateway,
          lab.token,
          'POST',
          '/control/operations',
          {
            operation: 'point_write',
            expected_channel_id: lab.channel.id,
            expected_device_id: lab.device.id,
            expected_configuration_revision:
              lab.detail.configuration.applied_revision,
            target_id: lab.control.id,
            input: 0.5,
            idempotency_key: randomUUID(),
            timeout_ms: 5000,
          },
        );
        await expect
          .poll(async () => {
            const result = await api(
              request,
              gateway,
              lab.token,
              'GET',
              `/control/operations/${receipt.operation_id}`,
            );
            return result.operation.state;
          })
          .toBe('protocolSucceeded');
        expect(peer.output()).toContain('CONTROL:48:OK');
        expect(peer.output()).not.toContain('GI_COMPLETED');
        expect(peer.child.kill('SIGUSR1')).toBe(true);
        await expect.poll(() => peer.output()).toContain('GI_COMPLETED');
        await writeFile(
          testInfo.outputPath('monitoring-during-interrogation.json'),
          JSON.stringify(
            frames.map((frame) => JSON.parse(frame)),
            null,
            2,
          ),
        );
        await page.screenshot({
          path: testInfo.outputPath('monitoring-during-interrogation.png'),
        });
        return;
      }
      const read = { kind: 'counter', ca: 0x12_34, qualifier: 5 };
      const anonymous = await invoke(
        request,
        gateway,
        lab.channel.id,
        lab.inventory.configurationRevision,
        read,
      );
      expect(anonymous.status()).toBe(401);
      for (const payload of [
        { kind: 'counter', ca: 0x12_34, qualifier: 69 },
        { kind: 'counter', ca: 0x12_34, qualifier: 133 },
        { kind: 'counter', ca: 0x12_34, qualifier: 197 },
        { kind: 'general', ca: 0x12_35, qualifier: 20 },
        { kind: 'general', ca: 0x12_34, qualifier: 20, freeze: true },
      ]) {
        const denied = await invoke(
          request,
          gateway,
          lab.channel.id,
          lab.inventory.configurationRevision,
          payload,
          lab.token,
        );
        expect(denied.status(), await denied.text()).toBe(422);
      }
      const stale = await invoke(
        request,
        gateway,
        lab.channel.id,
        (BigInt(lab.inventory.configurationRevision) + 1n).toString(),
        read,
        lab.token,
      );
      expect(stale.status(), await stale.text()).toBe(409);
      expect(peer.output()).not.toContain('CI_REQUEST');
      const initialPassword = `Reader ${randomUUID()}`;
      await api(request, gateway, lab.token, 'POST', '/user', {
        username: 'interrogation_reader',
        nickname: 'Read service operator',
        password: initialPassword,
      });
      const users = await api(request, gateway, lab.token, 'GET', '/user/list');
      const reader = users.find(
        (entry: { username: string }) =>
          entry.username === 'interrogation_reader',
      );
      await api(request, gateway, lab.token, 'POST', '/role', {
        name: 'Channel observation only',
        code: 'INTERROGATION_READER',
        type: 1,
      });
      const roles = await api(request, gateway, lab.token, 'GET', '/role/list');
      const role = roles.find(
        (entry: { code: string }) => entry.code === 'INTERROGATION_READER',
      );
      await api(
        request,
        gateway,
        lab.token,
        'PUT',
        `/role/${role.id}/permissions`,
        [{ kind: 'scope', resource: 'channel:read', operation: 'access' }],
      );
      await api(
        request,
        gateway,
        lab.token,
        'PUT',
        `/user/${reader.id}/roles`,
        [role.id],
      );
      async function readerLogin(password: string) {
        const response = await request.post(
          `${gateway.origin}/api/auth/login`,
          {
            headers: { 'X-Gateway-Contract': 'boot' },
            data: {
              username: 'interrogation_reader',
              password,
              request_id: randomUUID(),
            },
          },
        );
        expect(response.status()).toBe(200);
        const body = await response.json();
        return body.data.token as string;
      }
      const bootstrap = await readerLogin(initialPassword);
      const changedPassword = `Changed reader ${randomUUID()}`;
      await api(request, gateway, bootstrap, 'PUT', '/auth/password', {
        old_password: initialPassword,
        new_password: changedPassword,
      });
      const readerToken = await readerLogin(changedPassword);
      const allowed = await invoke(
        request,
        gateway,
        lab.channel.id,
        lab.inventory.configurationRevision,
        read,
        readerToken,
      );
      expect(allowed.status(), await allowed.text()).toBe(422);
      const rejected = await allowed.json();
      const forbidden = await request.post(
        `${gateway.origin}/api/control/operations`,
        {
          headers: { ...lab.headers, Authorization: `Bearer ${readerToken}` },
          data: {
            operation: 'point_write',
            expected_channel_id: lab.channel.id,
            expected_device_id: lab.device.id,
            expected_configuration_revision:
              lab.detail.configuration.applied_revision,
            target_id: lab.control.id,
            input: 0.5,
            idempotency_key: randomUUID(),
            timeout_ms: 5000,
          },
        },
      );
      expect(forbidden.status()).toBe(403);
      await api(
        request,
        gateway,
        lab.token,
        'PUT',
        `/role/${role.id}/permissions`,
        [],
      );
      const revoked = await invoke(
        request,
        gateway,
        lab.channel.id,
        lab.inventory.configurationRevision,
        read,
        readerToken,
      );
      expect(revoked.status()).toBe(403);
      // A reader of the channel has no physical engineering authority.
      const blockedDraft = await request.post(
        `${gateway.origin}/api/commissioning/drafts`,
        {
          headers: { ...lab.headers, Authorization: `Bearer ${readerToken}` },
          data: {
            request_id: randomUUID(),
            protocol: 'iec104',
            channel_id: lab.channel.id,
          },
        },
      );
      expect(blockedDraft.status()).toBe(403);
      const activeAssociation = associationCount(peer.output());
      const announce = async (ioa: number) => {
        expect(peer.child.kill('SIGUSR2')).toBe(true);
        await expect
          .poll(() => peer.output())
          .toContain(`STATION:4660:${ioa}:3`);
        const before = peer.output().split('PROCESS').length;
        await expect
          .poll(() => peer.output().split('PROCESS').length)
          .toBeGreaterThan(before + 1);
      };
      await announce(65_553);
      const draft = await api(
        request,
        gateway,
        lab.token,
        'POST',
        '/commissioning/drafts',
        {
          request_id: randomUUID(),
          protocol: 'iec104',
          channel_id: lab.channel.id,
          device_id: lab.device.id,
        },
      );
      const root = `/commissioning/drafts/${draft.draft_id}`;
      const start = await api(
        request,
        gateway,
        lab.token,
        'POST',
        `${root}/tasks`,
        {
          expected_draft_rev: '1',
          mode: 'observe',
          duration_secs: 30,
        },
      );
      const job = `/commissioning/tasks/${start.task_id}`;
      const progress = () => api(request, gateway, lab.token, 'GET', job);
      await expect
        .poll(progress)
        .toMatchObject({ phase: 'observing', interrogation: false });
      const active = await request.post(
        `${gateway.origin}/api${job}/commands`,
        {
          headers: lab.headers,
          data: {
            draft_id: draft.draft_id,
            expected_draft_rev: '1',
            operation: 'general',
            ca: 4660,
            qualifier: 20,
          },
        },
      );
      expect(active.status(), await active.text()).toBe(409);
      await announce(65_554);
      await expect
        .poll(
          async () => {
            const state = await progress();
            if (state.phase !== 'observing') {
              const trafficLog = await readFile(
                `${gateway.directory}/gateway.log`,
                'utf8',
              );
              const messages = trafficLog
                .split('\n')
                .filter((line) =>
                  line.includes('commissioning task did not complete'),
                );
              throw new Error(JSON.stringify({ state, messages }));
            }
            return JSON.stringify(state);
          },
          { timeout: 2000 },
        )
        .toContain('"entries":2');
      await api(request, gateway, lab.token, 'POST', `${job}/stop`);
      await expect.poll(progress).toMatchObject({
        phase: 'completed',
        entries: 2,
        draft_rev: '2',
        gaps: 0,
      });
      await announce(65_555);
      const result = await progress();
      const readback = await api(
        request,
        gateway,
        lab.token,
        'GET',
        `${root}/entries?draft_rev=2&source_id=${result.source_id}`,
      );
      expect(
        readback.entries
          .map((entry: { native_id: string }) => entry.native_id)
          .toSorted(),
      ).toEqual(['4660:65543:1', '4660:65554:1']);
      expect(associationCount(peer.output())).toBe(activeAssociation);
      expect(peer.output()).not.toContain('GI_REQUEST');
      expect(peer.output()).not.toContain('CI_REQUEST');
      await page.goto(`${gateway.origin}/#/southward/channel`);
      const row = page.getByRole('row').filter({ hasText: lab.channel.name });
      await expect(row).toBeVisible();
      await expect(
        row.getByRole('button', { name: 'IEC104 只读召唤', exact: true }),
      ).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath('operator-passive-observation.png'),
      });
      await writeFile(
        testInfo.outputPath('read-only-authority.json'),
        JSON.stringify(
          {
            rejected,
            anonymous: anonymous.status(),
            stale: stale.status(),
            forbiddenControl: forbidden.status(),
            revoked: revoked.status(),
          },
          null,
          2,
        ),
      );
      expect(peer.output()).not.toContain('CI_REQUEST');
      expect(peer.output()).not.toContain('CONTROL:');
    } finally {
      await stopPeer(peer.child);
      await writeFile(
        testInfo.outputPath('interrogation-peer.log'),
        peer.output(),
      );
    }
  });
}

for (const scheduled of [true, false]) {
  test(`IEC104 supplement ${scheduled ? 'with existing GI' : 'without GI'} preserves the active association and waits for real samples`, async ({
    gateway,
    request,
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    const output = scheduled ? await stationReader() : undefined;
    if (output)
      await gateway.restart(undefined, () =>
        appendFileSync(
          resolve(gateway.directory, 'gateway.toml'),
          `\n[[general.commissioning.readers]]\nidentity="station-recipient"\napp_id=1\nrevision=1\nsink="opcua"\nendpoint="${
            output.url
          }"\nmax_bytes=262144\ntimeout_ms=9500\n`,
        ),
      );
    const peer = await startPeer(false, 'supplement');
    try {
      const lab = await configure(
        request,
        gateway,
        peer.port,
        scheduled ? 'supplement-gi' : 'supplement-passive',
        output,
      );
      const post = (path: string, data?: unknown) =>
        api(request, gateway, lab.token, 'POST', path, data);
      const get = (path: string) =>
        api(request, gateway, lab.token, 'GET', path);
      if (scheduled) await expect.poll(peer.output).toContain('GI_HELD');
      const connections = associationCount(peer.output());
      expect(connections).toBe(1);
      const item = (id: string) => page.getByTestId(id);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const observedRequests: string[] = [];
      page.on('request', (r) => {
        const path = new URL(r.url()).pathname;
        if (
          path.endsWith('/tasks') ||
          path.includes('/commands') ||
          path === '/api/commissioning/changes'
        ) {
          observedRequests.push(
            path.endsWith('/tasks')
              ? String((r.postDataJSON() as { mode: string }).mode)
              : path,
          );
        }
      });
      await page.setViewportSize({ width: 1500, height: 960 });
      await login(page, gateway, lab.password);
      await page.goto(
        `${gateway.origin}/#/southward/commissioning?channel_id=${
          lab.channel.id
        }&device_id=${lab.device.id}`,
      );
      await expect(
        page
          .locator('.ant-select-selection-item')
          .filter({ hasText: lab.device.device_name }),
      ).toBeVisible();
      await item('create-draft').click();
      await expect(item('point-table')).toBeAttached();
      const draftId = new URLSearchParams(page.url().split('?')[1]).get(
        'draft',
      );
      if (!draftId) throw new Error('Missing UI-issued draft');
      const root = `/commissioning/drafts/${draftId}`;
      await expect(item('connect')).toHaveCount(0);
      await expect(item('general')).toHaveCount(0);
      await item('point-table').setInputFiles({
        name: 'Station engineering table.json',
        mimeType: 'application/json',
        buffer: Buffer.from(
          JSON.stringify({
            protocol: 'iec104',
            points: [101, 110].map((ioa) => ({
              key: `supplement_${ioa}`,
              name: `Additional status ${ioa}`,
              device: '4660',
              driver_config: { ioa, typeId: 1 },
              data_type: 0,
            })),
          }),
        ),
      });
      await item('parse').click();
      await expect(item('entry-1')).toContainText('4660:101:1');
      await expect(item('entry-2')).toContainText('4660:110:1');
      const sourceDraft = await get(root);
      const [source] = sourceDraft.sources;
      await item('step-sources').click();
      const start = page.waitForResponse(
        (r) =>
          r.url().endsWith(`${root}/tasks`) && r.request().method() === 'POST',
      );
      await item('observe').click();
      const response = await start;
      expect(response.status(), await response.text()).toBe(200);
      const responseBody = await response.json();
      const task = responseBody.data;
      const url = `/commissioning/tasks/${task.task_id}`;
      await expect(item('task-status')).toContainText('候选 1 项');
      const foreign = await request.get(`${gateway.origin}/api${url}`, {
        headers: lab.headers,
      });
      expect(foreign.status()).toBe(404);
      if (scheduled) {
        expect(peer.child.kill('SIGUSR1')).toBe(true);
        await expect.poll(peer.output).toContain('GI_COMPLETED');
        await expect(item('task-status')).toContainText('候选 2 项');
      }
      const finished = page.waitForResponse(async (r) => {
        if (
          !(r.url().endsWith(url) || r.url().endsWith(`${url}/stop`)) ||
          r.status() !== 200
        )
          return false;
        const observedBody = await r.json();
        return observedBody.data.phase === 'completed';
      });
      await item('stop-task').click();
      const finishedResponse = await finished;
      const finishedBody = await finishedResponse.json();
      expect(finishedBody.data).toMatchObject({
        phase: 'completed',
        draft_rev: '3',
        gaps: 0,
      });
      await expect(item('source-observation')).toHaveAttribute(
        'aria-current',
        'true',
      );
      await expect(item('candidate-table')).toContainText('4660:100:1');
      await expect(item('candidate-table')).not.toContainText('4660:110:1');
      await (scheduled
        ? expect(item('candidate-table')).toContainText('4660:101:1')
        : expect(item('candidate-table')).not.toContainText('4660:101:1'));
      await item('source-engineering').click();
      await expect(item('entry-2')).toContainText('4660:110:1');
      await item('choose-all').click();
      await item('assign').click();
      await confirmPopover(page);
      await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible();
      const pendingReview = page.waitForResponse((r) =>
        r.url().endsWith(`${root}/preview`),
      );
      await item('review-change').click();
      const reviewed = await pendingReview;
      expect(reviewed.status(), await reviewed.text()).toBe(200);
      const reviewBody = await reviewed.json();
      const review = reviewBody.data;
      expect(review).toMatchObject({
        new_points: 2,
        retained: 1,
        changed: 0,
        removed: 0,
        unobserved: scheduled ? 1 : 2,
        activation: 'in_session',
        reconnect_channels: [],
        can_publish: true,
      });
      await expect(item('review')).toContainText('在当前会话追加读点');
      await expect(item('comparison-list').locator('button')).toHaveCount(2);
      await (scheduled
        ? expect(item('review-apps')).toContainText('Station reader')
        : expect(item('review')).toContainText('没有已关联的下游应用'));
      await page.screenshot({
        path: testInfo.outputPath('supplement-review.png'),
      });
      const pendingChange = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          r.url().endsWith('/api/commissioning/changes'),
      );
      await item('publish-change').click();
      const published = await pendingChange;
      expect(published.status(), await published.text()).toBe(200);
      const changeBody = await published.json();
      const change = changeBody.data;
      await expect(item('activation-state')).toHaveText('配置已生效');
      await expect(item('proof-expected')).toHaveText('2');
      await expect(item('proof-observed')).toHaveText('0');
      await expect(item('proof-qualified')).toHaveText('0');
      expect(observedRequests).toEqual([
        'observe',
        '/api/commissioning/changes',
      ]);
      expect(change.channels[0], JSON.stringify(change)).toMatchObject({
        channel_id: lab.channel.id,
        state: 'active',
        diagnostic: null,
      });
      expect(change.channels[0].applied).toBe(
        change.channels[0].target_revision,
      );
      const window = change.channels[0].verification;
      expect(window, JSON.stringify(change)).toMatchObject({
        activated: true,
        state: 'active',
        expected: 2,
        observed: 0,
        qualified: 0,
        gaps: '0',
      });
      const proofUrl = `/commissioning/verification-runs/${window.run_id}`;
      const before = await get(proofUrl);
      expect(before.rows).toMatchObject([
        {
          key: 'supplement_101',
          first: null,
          first_qualified: false,
          source: { source_id: source.source_id, ordinal: 1 },
        },
        {
          key: 'supplement_110',
          first: null,
          first_qualified: false,
          source: { source_id: source.source_id, ordinal: 2 },
        },
      ]);
      const pageOne = await get(`${proofUrl}?limit=1`);
      expect(pageOne.rows).toEqual([before.rows[0]]);
      expect(pageOne.next).toBe(before.rows[0].point_id);
      const remainingProof = await get(
        `${proofUrl}?limit=1&after=${pageOne.next}`,
      );
      expect(remainingProof.rows).toEqual([before.rows[1]]);
      expect(peer.output()).not.toContain('CI_REQUEST');
      expect(associationCount(peer.output())).toBe(connections);
      expect(peer.output().match(/GI_REQUEST/g) ?? []).toHaveLength(
        scheduled ? 1 : 0,
      );
      const monitor = await page.context().newPage();
      await monitor.goto(`${gateway.origin}/#/maintenance/monitor`);
      await monitor.getByRole('combobox').nth(0).press('ArrowDown');
      await monitor
        .locator('.ant-select-dropdown:visible')
        .getByText(lab.channel.name, { exact: true })
        .click();
      await monitor.getByRole('combobox').nth(1).press('ArrowDown');
      await monitor
        .locator('.ant-select-dropdown:visible')
        .getByText(lab.device.device_name, { exact: true })
        .click();
      const current = (key: string) =>
        monitor
          .locator('tr')
          .filter({ has: monitor.getByText(key, { exact: true }) })
          .getByText('当前', { exact: true });
      await expect(current('service-pulse')).toBeVisible();
      await expect(current('supplement_101')).toHaveCount(0);
      await expect(current('supplement_110')).toHaveCount(0);
      expect(peer.child.kill('SIGUSR2')).toBe(true);
      await expect.poll(peer.output).toContain('STATION:4660:101:3');
      await expect(current('supplement_101')).toBeVisible();
      await expect(item('proof-observed')).toHaveText('1');
      await expect(item('proof-qualified')).toHaveText('1');
      await page.screenshot({
        path: testInfo.outputPath('supplement-one.png'),
      });
      if (output) await checkRecipient(output, 101);
      await expect
        .poll(() => get(proofUrl))
        .toMatchObject({
          summary: { state: 'active', observed: 1, qualified: 1, gaps: '0' },
          rows: [
            {
              key: 'supplement_101',
              first_qualified: true,
              first: {
                observation: '1',
                sample: {
                  pointKey: 'supplement_101',
                  updateKind: 'observation',
                  freshness: 'current',
                },
              },
            },
            { key: 'supplement_110', first: null },
          ],
        });
      await expect(current('supplement_110')).toHaveCount(0);
      expect(peer.child.kill('SIGUSR2')).toBe(true);
      await expect.poll(peer.output).toContain('STATION:4660:110:3');
      await expect(current('supplement_110')).toBeVisible();
      await expect
        .poll(() => get(proofUrl))
        .toMatchObject({
          summary: { state: 'complete', observed: 2, qualified: 2, gaps: '0' },
          rows: [
            { first_qualified: true },
            {
              first_qualified: true,
              first: {
                observation: '1',
                sample: {
                  pointKey: 'supplement_110',
                  sourceQuality: { validity: 'good' },
                },
              },
            },
          ],
        });
      await expect(item('proof-observed')).toHaveText('2');
      await expect(item('proof-qualified')).toHaveText('2');
      await expect(item('proof-gaps')).toHaveText('0');
      if (output) {
        await checkRecipient(output, 110);
        await expect
          .poll(async () => {
            const currentProof = await get(proofUrl);
            return currentProof.rows.map(
              (v: { outputs: unknown[] }) => v.outputs.length,
            );
          })
          .toEqual([1, 1]);
        const proof = item('verification');
        await proof.getByRole('button', { name: /^刷\s*新$/ }).click();
        const checks = proof.getByRole('button', {
          name: '独立读回',
          exact: true,
        });
        await expect(checks).toHaveCount(2);
        for (const index of [0, 1]) {
          const response = page.waitForResponse((r) =>
            r.url().endsWith('/readbacks'),
          );
          await checks.nth(index).click();
          await confirmPopover(page);
          const inspected = await response;
          expect(inspected.status(), await inspected.text()).toBe(200);
          const inspectedBody = await inspected.json();
          const result = inspectedBody.data;
          expect(result, JSON.stringify(result)).toMatchObject({
            reader: 'station-recipient',
            finding: 'matched',
          });
          await expect(
            proof.getByText('独立记录匹配', { exact: true }),
          ).toHaveCount(index + 1);
        }
      } else
        await expect(
          item('verification').getByText('没有已关联的下游应用'),
        ).toHaveCount(2);
      await page.screenshot({
        path: testInfo.outputPath('supplement-two.png'),
      });
      expect(errors).toEqual([]);
      const earlier = await get(proofUrl);
      const recheck = await post(
        `/commissioning/changes/${change.change_id}/verification-runs`,
        {
          channel_id: lab.channel.id,
          revision: window.revision,
          points: [before.rows[1].point_id],
          applications: [],
        },
      );
      const recheckUrl = `/commissioning/verification-runs/${recheck.run_id}`;
      expect(await get(recheckUrl)).toMatchObject({
        summary: {
          state: 'active',
          predecessor: window.run_id,
          expected: 1,
          observed: 0,
          qualified: 0,
        },
        rows: [{ first: null, key: 'supplement_110' }],
      });
      expect(await get(proofUrl)).toEqual(earlier);
      expect(associationCount(peer.output())).toBe(connections);
      expect(peer.output().match(/GI_REQUEST/g) ?? []).toHaveLength(
        scheduled ? 1 : 0,
      );
      expect(peer.output()).not.toContain('CI_REQUEST');
      await monitor.screenshot({
        path: testInfo.outputPath('supplement-monitor.png'),
      });
      await monitor.close();
    } finally {
      await stopPeer(peer.child);
      await writeFile(
        testInfo.outputPath('supplement-station.log'),
        peer.output(),
      );
    }
  });
}

test('IEC104 browser commissions a station without a channel and restricts the installed device to passive observation', async ({
  gateway,
  request,
  page,
}, testInfo) => {
  const peer = await startPeer(false, true);
  try {
    const { password, token } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec104',
    );
    const endpoint = `127.0.0.1:${peer.port}`;
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `\n[[general.commissioning.isolated_targets]]\nprotocol="iec104"\nendpoint="${
          endpoint
        }"\nsource_ip="127.0.0.1"\ninterface="${
          process.platform === 'darwin' ? 'lo0' : 'lo'
        }"\n`,
      ),
    );
    const bearer = await loginAdmin(request, gateway, password);
    const get = (path: string) => api(request, gateway, bearer, 'GET', path);
    const item = (id: string) => page.getByTestId(id);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await enterWorkspace(page, gateway, password);
    await item('protocol-iec104').click();
    await item('create-draft').click();
    await addDevice(page, 'RTU 4660', 'RTU', 4660);
    await item('channel-name').fill('工作台站端');
    await page.getByLabel('主机地址', { exact: true }).fill('127.0.0.1');
    await page.getByLabel('端口', { exact: true }).fill(String(peer.port));
    await item('enable-on-commit').click();
    await item('save-connection').click();
    await item('connect').click();
    await expect(item('general')).toBeEnabled();
    expect(peer.output()).not.toContain('GI_REQUEST');
    expect(await get('/channel/list')).toEqual([]);
    await item('step-connection').click();
    await expect(item('stop-task')).toBeVisible();
    await item('step-sources').click();
    await expect(item('general')).toBeEnabled();
    await item('general').click();
    await expect.poll(peer.output).toContain('GI_HELD');
    expect(peer.child.kill('SIGUSR1')).toBe(true);
    await expect(item('entry-1')).toContainText('4660:65543:1');
    await expect(item('entry-2')).toContainText('4660:65544:1');
    await expect(item('review-change')).toBeDisabled();
    await expect(item('apply-binding')).toBeDisabled();
    await item('stop-task').click();
    await expect(item('apply-binding')).toBeEnabled();
    expect(associationCount(peer.output())).toBe(1);
    await item('business-key').fill('station_contact');
    await item('apply-binding').click();
    await expect(item('unselect')).toBeVisible();
    await item('review-change').click();
    await expect(item('count-newPoints')).toHaveText('1');
    await expect(item('count-newChannels')).toHaveText('1');
    await item('publish-change').click();
    await expect(item('activation-state')).toHaveText('配置已生效');
    await expect(item('proof-qualified')).toHaveText('1');
    expect(associationCount(peer.output())).toBe(2);
    await expect(page.getByText('没有已关联的下游应用')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('activation.png') });
    const [channel] = await get('/channel/list');
    const [device] = await get(`/channel/${channel.id}/sub-devices`);
    await page.goto(
      `${gateway.origin}/#/southward/commissioning?channel_id=${
        channel.id
      }&device_id=${device.id}`,
    );
    await expect(
      page
        .locator('.ant-select-selection-item')
        .filter({ hasText: 'RTU 4660' }),
    ).toBeVisible();
    await item('create-draft').click();
    await expect(item('connect')).toHaveCount(0);
    await item('observe').click();
    await expect(item('task-status')).toContainText('候选 1 项');
    await item('stop-task').click();
    await expect(item('entry-1')).toContainText('4660:65543:1');
    await expect(item('review-change')).toBeEnabled();
    expect(associationCount(peer.output())).toBe(2);
    expect(peer.output().match(/GI_REQUEST/g)).toHaveLength(1);
    expect(peer.output()).not.toContain('CI_REQUEST');
    expect(peer.output()).not.toContain('CONTROL:');
    expect(errors).toEqual([]);
  } finally {
    await stopPeer(peer.child);
    await writeFile(
      testInfo.outputPath('interrogation-peer.log'),
      peer.output(),
    );
  }
});

test('IEC104 empty channel accepts 500 engineering points then two quick additions on one active association', async ({
  gateway,
  request,
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const peer = await startPeer(false, 'supplement');
  try {
    const { password, token } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec104',
    );
    const get = (path: string) => api(request, gateway, token, 'GET', path);
    const post = (path: string, data: unknown) =>
      api(request, gateway, token, 'POST', path, data);
    const [driver] = await get('/driver/list');
    const name = 'Standby feeder';
    await publishFixture(
      request,
      gateway,
      token,
      'POST',
      '/channel',
      channelCreateRequest({
        name,
        driverId: driver.id,
        status: 1,
        collectionType: 0,
        period: null,
        reportType: 0,
        connectionPolicy: {
          connectTimeoutMs: 3000,
          readTimeoutMs: 15_000,
          writeTimeoutMs: 1500,
        },
        driverConfig: {
          host: '127.0.0.1',
          port: peer.port,
          autoStartupGeneralInterrogation: false,
          autoStartupCounterInterrogation: false,
          periodicGiIntervalSecs: 0,
          periodicCiIntervalSecs: 0,
          dataSilenceTimeoutSecs: 0,
        },
      }),
    );
    const [channel] = await get('/channel/list');
    const devices = `/channel/${channel.id}/sub-devices`;
    expect(await get(devices)).toEqual([]);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const item = (id: string) => page.getByTestId(id);
    await page.setViewportSize({ width: 1500, height: 980 });
    await enterWorkspace(page, gateway, password);
    await page.goto(
      `${gateway.origin}/#/southward/commissioning?channel_id=${channel.id}`,
    );
    await expect(
      page.locator('.ant-select-selection-item').filter({ hasText: name }),
    ).toBeVisible();
    await item('create-draft').click();
    await item('step-connection').click();
    await addDevice(page, 'RTU 4660', 'RTU', 4660);
    await item('step-sources').click();
    await item('point-table').setInputFiles({
      name: 'Feeder.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          protocol: 'iec104',
          points: Array.from({ length: 500 }, (_, index) => {
            const ioa = index ? index + 199 : 100;
            return {
              name: `Feeder ${ioa}`,
              key: `initial_${ioa}`,
              device: '4660',
              driver_config: { ioa, typeId: 1 },
              data_type: 0,
            };
          }),
        }),
      ),
    });
    await item('parse').click();
    await expect(item('entry-1')).toContainText('4660:100:1');
    await item('choose-all').click();
    await item('assign').click();
    await confirmPopover(page);
    await expect(page.getByText('已选 500 项', { exact: true })).toBeVisible();
    await item('review-change').click();
    await expect(item('count-newChannels')).toHaveText('0');
    await expect(item('count-newPoints')).toHaveText('500');
    await expect(item('count-newDevices')).toHaveText('1');
    expect(await get(devices)).toEqual([]);
    await item('publish-change').click();
    await expect(item('activation-state')).toHaveText('未启用');
    expect(associationCount(peer.output())).toBe(0);
    const [device] = await get(devices);
    const prior = await get('/point/list');
    expect(prior).toHaveLength(500);
    await page.goto(`${gateway.origin}/#/southward/channel`);
    const feeder = page
      .locator('tr')
      .filter({ hasText: name })
      .filter({ has: page.getByRole('switch') });
    await feeder.getByRole('switch').click();
    await expect(item('edit-enrollment')).toContainText('500');
    await expect(item('edit-reconnect')).toHaveCount(0);
    const enabling = page.waitForResponse(
      (res) =>
        res.url().endsWith('/api/commissioning/changes') &&
        res.request().method() === 'POST',
    );
    await item('edit-publish').click();
    const enabled = await enabling;
    expect(enabled.status(), await enabled.text()).toBe(200);
    const activationBody = await enabled.json();
    const result = activationBody.data;
    expect(result).toMatchObject({
      evidence: 'readback',
      channels: [
        {
          target_revision: '3',
          state: 'active',
          verification: { expected: 500 },
        },
      ],
    });
    await expect(item('proof-expected')).toHaveText('500');
    await expect(item('proof-qualified')).toHaveText('1');
    expect(associationCount(peer.output())).toBe(1);
    const scoped = `/commissioning/verification-runs/${
      result.channels[0].verification.run_id
    }`;
    await page.screenshot({
      path: testInfo.outputPath('first-activation.png'),
    });
    const headers = {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${token}`,
      Origin: gateway.origin,
    };
    const modelBytes = async () => {
      const live = await get('/system/lifecycle');
      const bytes = BigInt(live.driver_model_bytes_used);
      expect(bytes).toBeLessThanOrEqual(BigInt(live.managed_bytes_used));
      return bytes;
    };
    const baseBytes = await modelBytes();
    let previousBytes = baseBytes;
    const increases: bigint[] = [];
    for (const [position, ioa] of [101, 110].entries()) {
      const expected = String(3 + position);
      const key = `live_${ioa}`;
      const command = {
        device_id: device.id,
        name: `Live ${ioa}`,
        key,
        type: 1,
        data_type: 0,
        access_mode: 0,
        transform_negate: false,
        driver_config: { ioa, typeId: 1 },
      };
      const query = `/point?${new URLSearchParams({
        request_id: randomUUID(),
        expected: `${channel.id}@${expected}`,
      })}`;
      const proposal = await post(query, command);
      expect(proposal).toMatchObject({
        control_targets: 0,
        retired_grants: 0,
        reconnect_channels: [],
        channels: [
          {
            channel_id: channel.id,
            activation: 'in_session',
            expected,
            verification_points: 1,
            points: {
              retained: 500 + position,
              added: 1,
              removed: 0,
              changed: 0,
            },
          },
        ],
      });
      const changes = '/commissioning/changes';
      const approval = {
        change_id: randomUUID(),
        draft_id: proposal.draft_id,
        draft_rev: proposal.draft_rev,
        preview_id: proposal.preview_id,
        preview_digest: proposal.preview_digest,
        confirmed_reconnect_channels: [],
      };
      const reply = await post(changes, approval);
      const target = String(4 + position);
      expect(reply).toMatchObject({
        change_id: approval.change_id,
        channels: [
          {
            target_revision: target,
            applied: target,
            state: 'active',
            verification: {
              activated: true,
              expected: 1,
              observed: 0,
              gaps: '0',
            },
          },
        ],
      });
      const proof = `/commissioning/verification-runs/${
        reply.channels[0].verification.run_id
      }`;
      expect(await get(proof)).toMatchObject({
        rows: [{ key, source: null, first: null }],
      });
      const malformed = await request.post(
        `${gateway.origin}/api${query}&extra=bad`,
        { headers, data: command },
      );
      expect(malformed.status()).toBe(400);
      const conflict = await request.post(
        `${gateway.origin}/api/point?${new URLSearchParams({
          request_id: randomUUID(),
          expected: `${channel.id}@${expected}`,
        })}`,
        { headers, data: { ...command, key: `${key}_stale` } },
      );
      expect(conflict.status(), await conflict.text()).toBe(409);
      expect(peer.child.kill('SIGUSR2')).toBe(true);
      await expect.poll(peer.output).toContain(`STATION:4660:${ioa}:3`);
      await expect
        .poll(() => get(proof))
        .toMatchObject({
          summary: { state: 'complete', observed: 1, qualified: 1, gaps: '0' },
          rows: [
            {
              key,
              source: null,
              first: { observation: '1', sample: { pointKey: key } },
            },
          ],
        });
      const savedChange = await post(changes, approval);
      expect(savedChange.channels[0].target_revision).toBe(target);
      expect(associationCount(peer.output())).toBe(1);
      const currentBytes = await modelBytes();
      expect(currentBytes).toBeGreaterThan(previousBytes);
      increases.push(currentBytes - previousBytes);
      previousBytes = currentBytes;
    }
    // Identical single-point additions must retain only the new bindings.
    // No initial model or whole replacement table may stay behind on the first swap.
    await testInfo.attach('read-extension-bytes', {
      body: JSON.stringify({
        base: String(baseBytes),
        increases: increases.map(String),
        total: String(previousBytes),
      }),
      contentType: 'application/json',
    });
    expect(increases[0]).toBe(increases[1]);
    const priorWindow = await get(scoped);
    expect(priorWindow.summary).toMatchObject({
      state: 'interrupted',
      expected: 500,
      observed: 1,
    });
    const final = await get('/point/list');
    expect(final).toHaveLength(502);
    const added = new Set(['live_101', 'live_110']);
    expect(
      final.filter((point: { key: string }) => !added.has(point.key)),
    ).toEqual(prior);
    expect(peer.output()).not.toMatch(/GI_REQUEST|CI_REQUEST|CONTROL:/);
    expect(associationCount(peer.output())).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await stopPeer(peer.child);
    await writeFile(testInfo.outputPath('quick-additions.log'), peer.output());
  }
});
