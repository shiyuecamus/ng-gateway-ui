import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import process from 'node:process';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  publishFixture,
  test,
} from './gateway';
import {
  acquireMms,
  installMmsRoute,
  proposal,
  reviewIec,
  submitIec,
} from './mms-association';

test('isolated MMS capture binds two domains to the original draft and replays after restart without any installed channel', async ({
  gateway,
  request,
}) => {
  test.setTimeout(120_000);
  const binary = process.env.NG_IEC61850_ENGINEERING_PEER_BIN;
  test.skip(!binary, 'Requires the pinned public engineering peer');
  if (!binary) return;
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const address = reservation.address();
  if (!address || typeof address === 'string')
    throw new Error('Loopback peer port unavailable');
  const port = address.port;
  reservation.close();
  await once(reservation, 'close');
  const peer = spawn(binary, ['ed2', String(port), 'hierarchy'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  peer.stdout.on('data', (line) => {
    output += String(line);
  });
  try {
    await expect.poll(() => output).toContain('READY');
    await installMmsRoute(gateway, port);
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec61850',
    );
    const [driver] = await api(request, gateway, token, 'GET', '/driver/list');
    const channel = channelCreateRequest({
      name: 'Isolated MMS',
      driverId: driver.id,
      status: 1,
      collectionType: 0,
      period: 1000,
      reportType: 0,
      connectionPolicy: {
        connectTimeoutMs: 2000,
        readTimeoutMs: 5000,
        writeTimeoutMs: 3000,
      },
      driverConfig: {
        protocol: 'mms',
        transport: { kind: 'tcp', host: '127.0.0.1', port },
        association: {
          callingTransport: '0001',
          calledTransport: '0001',
          callingSession: '0001',
          calledSession: '0001',
          callingPresentation: '00000001',
          calledPresentation: '00000001',
        },
      },
    });
    const { asset, draft, source } = await acquireMms(
      request,
      gateway,
      token,
      port,
      { channel },
      ['PlantDomain', 'ParentDomain'],
    );
    expect(asset.source).toMatchObject({
      kind: 'draft_mms',
      draft_id: draft.draft_id,
      draft_revision: '1',
      configuration_epoch: '1',
      endpoint: `127.0.0.1:${port}`,
    });
    expect(asset.source.driver_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(asset.source).not.toHaveProperty('declarations');
    expect(asset.source).not.toHaveProperty('channel_id');
    expect(await api(request, gateway, token, 'GET', '/channel/list')).toEqual(
      [],
    );
    const headers = {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${token}`,
      Origin: gateway.origin,
    };
    const base = `/engineering/iec61850/assets/${source.digest}`;
    const original = await request.get(
      `${gateway.origin}/api${base}/original`,
      { headers },
    );
    expect(original.status()).toBe(200);
    const bytes = await original.body();
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      source.digest,
    );
    const record = JSON.parse(bytes.toString());
    expect(record.source.kind).toBe('draftMms');
    expect(record.declarations).toEqual({ kind: 'unrecorded' });
    expect(
      record.records.find(
        (row: { operation: { kind: string } }) =>
          row.operation.kind === 'hierarchyRead',
      ).operation.variables,
    ).toEqual([{ domain: 'PlantDomain', item: 'LLN0$SP$GrRef' }]);
    for (const { response } of record.records) {
      expect(response.session_epoch).toBe(asset.source.association_epoch);
      expect(response.config_epoch).toBe('1');
    }
    const other = await api(
      request,
      gateway,
      token,
      'POST',
      '/commissioning/drafts',
      { protocol: 'iec61850', request_id: randomUUID(), channel, devices: [] },
    );
    const misbound = await request.post(
      `${gateway.origin}/api/commissioning/drafts/${other.draft_id}/sources`,
      {
        headers,
        data: {
          label: 'wrong draft',
          expected_draft_rev: '1',
          asset_digest: source.digest,
        },
      },
    );
    expect(misbound.status(), await misbound.text()).toBe(422);
    await gateway.restart();
    const restored = await loginAdmin(request, gateway, password);
    expect(
      await api(request, gateway, restored, 'GET', '/channel/list'),
    ).toEqual([]);
    const model = await api(
      request,
      gateway,
      restored,
      'GET',
      `${base}/preview?limit=1`,
    );
    expect(model.asset).toEqual(asset);
    expect(model.servers[0].logical_device_count).toBe(2);

    // The archived draft is still not the documentary evidence for an installed channel.
    const auth = {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${restored}`,
      Origin: gateway.origin,
    };
    const declarations = await readFile(
      resolve(
        import.meta.dirname,
        '../../../../../ng-gateway-protocols/iec61850/tests/fixtures/scl/engineering.scd',
      ),
    );
    const imported = await request.post(
      `${gateway.origin}/api/engineering/iec61850/assets`,
      {
        headers: auth,
        multipart: {
          file: {
            name: 'plant.scd',
            mimeType: 'application/xml',
            buffer: Buffer.from(declarations),
          },
        },
      },
    );
    expect(imported.status(), await imported.text()).toBe(201);
    const importBody = await imported.json();
    const digest = importBody.data.digest;
    const program = proposal(port);
    program.channel.driver_id = driver.id;
    const staging = await reviewIec(
      request,
      gateway,
      restored,
      digest,
      program,
    );
    expect(staging.review.activation).toBe('disabled');
    const sheets = '/engineering/iec61850/drafts/';
    const worksheet = (id: string, revision: number, origin: string) =>
      `${sheets + id}/revisions/${revision}/mapping?origin=${origin}`;
    const saved = await api(
      request,
      gateway,
      restored,
      'GET',
      worksheet(staging.draft.draft_id, 2, 'draft'),
    );
    expect(saved).toMatchObject({
      asset_digest: digest,
      acquisition: program.acquisition,
      channel: { driver_id: driver.id, status: 1 },
    });
    const stale = await request.get(
      `${gateway.origin}/api${worksheet(staging.draft.draft_id, 1, 'draft')}`,
      { headers: auth },
    );
    expect(stale.status(), await stale.text()).toBe(409);
    const deployment = await submitIec(
      request,
      gateway,
      restored,
      staging.confirmation,
    );
    const id = deployment.publication.channel_id;
    const { asset: documented } = await acquireMms(
      request,
      gateway,
      restored,
      port,
      { channel_id: id },
      ['PlantDomain'],
    );
    expect(documented.source).toMatchObject({
      kind: 'mms',
      channel_id: id,
      configuration_revision: '1',
      declarations: { kind: 'published' },
    });
    const production = {
      ...program,
      target: { kind: 'extend', channel_id: id, base_revision: '1' },
      channel: { ...program.channel, status: 0, period: 200 },
    };
    const ready = await reviewIec(
      request,
      gateway,
      restored,
      digest,
      production,
      { channel_id: id },
    );
    expect(
      await api(
        request,
        gateway,
        restored,
        'GET',
        worksheet(ready.draft.draft_id, 2, 'installed'),
      ),
    ).toEqual(saved);
    const activated = await submitIec(
      request,
      gateway,
      restored,
      ready.confirmation,
    );
    const superseded = await request.get(
      `${gateway.origin}/api${worksheet(ready.draft.draft_id, 2, 'installed')}`,
      { headers: auth },
    );
    expect([404, 409], await superseded.text()).toContain(superseded.status());
    expect(activated.configuration).toMatchObject({
      state: 'active',
      applied_revision: '2',
    });
    const get = (path: string) => api(request, gateway, restored, 'GET', path);
    const post = (path: string, input: unknown) =>
      api(request, gateway, restored, 'POST', path, input);
    const devices = await get(`/channel/${id}/sub-devices`);
    const configured = await post('/commissioning/drafts', {
      request_id: randomUUID(),
      protocol: 'iec61850',
      channel_id: id,
      device_id: devices[0].id,
      devices: [],
    });
    const draftPath = `/commissioning/drafts/${configured.draft_id}`;
    const forbidden = await request.post(
      `${gateway.origin}/api${draftPath}/tasks`,
      {
        headers: auth,
        data: {
          mode: 'connect',
          endpoint: `127.0.0.1:${port}`,
          duration_secs: 20,
          expected_draft_rev: '1',
        },
      },
    );
    expect(forbidden.status(), await forbidden.text()).toBe(403);
    const basePath = `/channel/${id}/capabilities`;
    const advertised = await request.get(`${gateway.origin}/api${basePath}`, {
      headers: auth,
    });
    const capabilityBody = await advertised.json();
    expect(capabilityBody.definitions.map((d: { id: string }) => d.id)).toEqual(
      ['ng:southward:iec61850:tls-identity:boot'],
    );
    for (const operation of [
      'directory',
      'variable-type',
      'named-type',
      'data-set-members',
      'passive-read',
      'report-control-read',
    ]) {
      const direct = await request.post(
        `${gateway.origin}/api${basePath}/ng:southward:iec61850:mms:${operation}`,
        {
          headers: { ...auth, 'X-Gateway-Configuration-Revision': '2' },
          data: { class: 'domains' },
        },
      );
      expect(direct.status(), await direct.text()).toBe(422);
    }
    const observed = await post(`${draftPath}/tasks`, {
      mode: 'observe',
      device: 'PlantDomain',
      duration_secs: 2,
      expected_draft_rev: '1',
    });
    const job = `/commissioning/tasks/${observed.task_id}`;
    await expect
      .poll(() => get(job), { timeout: 8000 })
      .toMatchObject({
        phase: 'completed',
        entries: 2,
        gaps: 0,
        mms: false,
        services: false,
      });
    const current = await get(job);
    const page = await get(
      `${draftPath}/entries?draft_rev=2&source_id=${current.source_id}`,
    );
    expect(
      page.entries.map((row: { key: string }) => row.key).toSorted(),
    ).toEqual(['array-1', 'status']);
    for (const point of page.entries)
      expect(point).toMatchObject({
        parent: 'PlantDomain',
        readable: true,
        writable: false,
        sample: { value_present: true },
      });
    const channelDetail = await get(`/channel/detail/${id}`);
    expect(channelDetail.configuration.desired_revision).toBe('2');
  } finally {
    if (peer.exitCode === null && peer.signalCode === null) {
      const ended = once(peer, 'exit');
      peer.kill('SIGTERM');
      await ended;
    }
    expect(peer.exitCode).toBe(0);
  }
});

test('IEC61850 commissions an empty stopped channel from an independent MMS model and verifies first samples after a rejected scope', async ({
  gateway,
  request,
}) => {
  test.setTimeout(120_000);
  const binary = process.env.NG_IEC61850_ENGINEERING_PEER_BIN;
  test.skip(!binary, 'Requires the pinned public engineering peer');
  if (!binary) return;
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const address = reservation.address();
  if (!address || typeof address === 'string')
    throw new Error('Loopback peer port unavailable');
  const port = address.port;
  reservation.close();
  await once(reservation, 'close');
  const peer = spawn(binary, ['ed2', String(port), 'hierarchy'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  peer.stdout.on('data', (line) => {
    output += String(line);
  });
  try {
    await expect.poll(() => output).toContain('READY');
    await installMmsRoute(gateway, port, 4);
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec61850',
    );
    const [driver] = await api(request, gateway, token, 'GET', '/driver/list');
    const plan = proposal(port);
    plan.channel.driver_id = driver.id;
    const station = channelCreateRequest({
      name: plan.channel.name,
      driverId: driver.id,
      status: 1,
      collectionType: 1,
      period: 1000,
      reportType: 0,
      connectionPolicy: {
        connectTimeoutMs: 1000,
        readTimeoutMs: 1000,
        writeTimeoutMs: 1000,
      },
      driverConfig: plan.channel.connection_config,
    });
    const initial = await publishFixture(
      request,
      gateway,
      token,
      'POST',
      '/channel',
      station,
    );
    const channel = initial.channels[0];
    if (!channel) throw new Error('No empty channel receipt');
    expect(channel).toMatchObject({
      target_revision: '1',
      applied: '1',
      state: 'disabled',
    });
    const id = channel.channel_id;
    const scope = { channel_id: id };
    const get = (path: string) => api(request, gateway, token, 'GET', path);
    const members = `/channel/${id}/sub-devices`;
    expect(await get(members)).toEqual([]);
    const captured = await acquireMms(request, gateway, token, port, scope, [
      'PlantDomain',
    ]);
    expect(captured.asset.source).toMatchObject({
      kind: 'mms',
      channel_id: id,
      configuration_revision: '1',
      declarations: { kind: 'unrecorded' },
    });
    expect(await get(members)).toEqual([]);
    const headers = {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${token}`,
      Origin: gateway.origin,
    };
    const mapping = { ...plan.acquisition.mapping, access_point: null };
    const production = {
      ...plan,
      acquisition: { ...plan.acquisition, mapping },
      target: { kind: 'extend', channel_id: id, base_revision: '1' },
      channel: { ...plan.channel, status: 0, period: 200 },
    };
    const trial = await api(
      request,
      gateway,
      token,
      'POST',
      '/commissioning/drafts',
      { protocol: 'iec61850', request_id: randomUUID(), ...scope, devices: [] },
    );
    const path = `/engineering/iec61850/assets/${captured.source.digest}/drafts/${trial.draft_id}/revisions/1`;
    const invalid = await request.post(`${gateway.origin}/api${path}`, {
      headers,
      data: {
        ...production,
        acquisition: {
          ...production.acquisition,
          mapping: { ...mapping, access_point: 'ForeignAP' },
        },
      },
    });
    expect([400, 409, 422], await invalid.text()).toContain(invalid.status());
    expect(await get(`/commissioning/drafts/${trial.draft_id}`)).toMatchObject({
      draft_rev: '1',
      sources: [],
    });
    expect(await get(members)).toEqual([]);
    const mappingReply = await api(
      request,
      gateway,
      token,
      'POST',
      path,
      production,
    );
    expect(mappingReply.mapping.acquisition.access_point).toBeNull();
    const review = await api(
      request,
      gateway,
      token,
      'POST',
      `/commissioning/drafts/${trial.draft_id}/preview`,
      { expected_draft_rev: '2' },
    );
    expect(review).toMatchObject({
      new_devices: 1,
      new_points: 2,
      activation: 'start',
      reconnect_channels: [],
      can_publish: true,
    });
    expect(await get(members)).toEqual([]);
    const confirmation = {
      change_id: randomUUID(),
      draft_id: trial.draft_id,
      draft_rev: '2',
      preview_id: review.preview_id,
      preview_digest: review.preview_digest,
      confirmed_reconnect_channels: [],
    };
    const result = await submitIec(request, gateway, token, confirmation);
    expect(result.configuration).toMatchObject({
      state: 'active',
      desired_revision: '2',
      applied_revision: '2',
    });
    expect(result.change.channels[0]).toMatchObject({
      channel_id: id,
      verification: { revision: '2', expected: 2, activated: true },
    });
    const verification = result.change.channels[0]?.verification;
    if (!verification)
      throw new Error('No verification was recorded for first activation');
    const proof = `/commissioning/verification-runs/${verification.run_id}`;
    await expect
      .poll(() => get(proof), { timeout: 14_000 })
      .toMatchObject({
        summary: {
          change_id: confirmation.change_id,
          state: 'partial',
          observed: 2,
          qualified: 1,
          gaps: '0',
        },
      });
    const evidence = await get(proof);
    expect(evidence.rows.map((r: { key: string }) => r.key).toSorted()).toEqual(
      ['array-1', 'status'],
    );
    // GGIO1.Ind includes q, whereas Vector.mag[1].f carries no quality member.
    const good = evidence.rows.find(
      (row: { key: string }) => row.key === 'status',
    );
    const unknown = evidence.rows.find(
      (row: { key: string }) => row.key === 'array-1',
    );
    expect(good).toMatchObject({
      first_qualified: true,
      first: {
        sample: { pointKey: 'status', sourceQuality: { validity: 'good' } },
      },
    });
    expect(unknown).toMatchObject({
      first_qualified: false,
      subsequent_qualified: null,
      first: {
        sample: { pointKey: 'array-1', sourceQuality: { validity: 'unknown' } },
      },
    });
    const follow = await api(
      request,
      gateway,
      token,
      'POST',
      `/commissioning/changes/${confirmation.change_id}/verification-runs`,
      {
        channel_id: id,
        revision: '2',
        points: [good.point_id],
        applications: [],
      },
    );
    const checked = `/commissioning/verification-runs/${follow.run_id}`;
    await expect
      .poll(() => get(checked))
      .toMatchObject({
        summary: {
          state: 'complete',
          predecessor: verification.run_id,
          expected: 1,
          observed: 1,
          qualified: 1,
          gaps: '0',
        },
      });
    expect(await get(members)).toHaveLength(1);
    await gateway.restart();
    const restored = await loginAdmin(request, gateway, password);
    expect(await api(request, gateway, restored, 'GET', proof)).toMatchObject({
      summary: { state: 'partial', observed: 2, qualified: 1, gaps: '0' },
      rows: evidence.rows,
    });
    expect(await api(request, gateway, restored, 'GET', checked)).toMatchObject(
      {
        summary: {
          state: 'complete',
          predecessor: verification.run_id,
          expected: 1,
          qualified: 1,
        },
      },
    );
    expect(
      await api(
        request,
        gateway,
        restored,
        'POST',
        '/commissioning/changes',
        confirmation,
      ),
    ).toMatchObject({
      change_id: confirmation.change_id,
      channels: [{ channel_id: id, target_revision: '2' }],
    });
    expect(await api(request, gateway, restored, 'GET', members)).toHaveLength(
      1,
    );
  } finally {
    if (peer.exitCode === null && peer.signalCode === null) {
      const ended = once(peer, 'exit');
      peer.kill('SIGTERM');
      await ended;
    }
    expect(peer.exitCode).toBe(0);
  }
});
