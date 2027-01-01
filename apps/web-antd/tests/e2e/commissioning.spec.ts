import type { CommissioningEditView } from '../../src/api/generated/commissioning-edit-view';
import type { PointUpdateRequest } from '../../src/api/generated/point-update-request';

import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  api,
  currentProposal,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  publishFixture,
  seedPublishedSources,
  test,
} from './gateway';

test('commissioning imports one hundred thousand project declarations under default quotas and rejects invalid trailing rows', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  const created = await api(
    request,
    gateway,
    token,
    'POST',
    '/commissioning/drafts',
    {
      request_id: randomUUID(),
      protocol: 'iec104',
      devices: [
        {
          local_ref: 'station',
          name: 'Station',
          device_type: 'RTU',
          driver_config: { ca: 4660 },
        },
      ],
    },
  );
  const root = `/commissioning/drafts/${created.draft_id}`;
  const project = JSON.stringify({
    protocol: 'iec104',
    points: Array.from({ length: 100_000 }, (_, offset) => {
      const ioa = offset + 1;
      return {
        name: `Status ${ioa}`,
        key: `si_${ioa}`,
        data_type: 0,
        device: '4660',
        driver_config: { ioa, typeId: 1 },
      };
    }),
  });
  const shape = { expected_draft_rev: '1', label: 'Station list', project };
  const post = async (body: typeof shape) =>
    request.post(`${gateway.origin}/api${root}/sources`, {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
        Origin: gateway.origin,
      },
      data: body,
      timeout: 30_000,
    });
  const wide = JSON.stringify({
    protocol: 'iec104',
    points: [
      {
        name: 'x'.repeat(131_072),
        data_type: 0,
        device: '4660',
        driver_config: { ioa: 1, typeId: 1 },
      },
    ],
  });
  const exceeded = await post({ ...shape, project: wide });
  expect(exceeded.status()).toBe(413);
  expect(exceeded.headers()['retry-after']).toBeUndefined();
  expect(await exceeded.json()).toMatchObject({
    error: 'EngineeringLimit',
    resource: 'project_row_bytes',
    maximum: 131_072,
    requested: Buffer.byteLength(JSON.stringify(JSON.parse(wide).points[0])),
  });
  const invalid = await post({
    ...shape,
    project: project.replace('"ioa":100000,', '"ioa":16777216,'),
  });
  const invalidBody = await invalid.text();
  expect(invalid.status(), invalidBody.slice(0, 500)).toBe(422);
  const emptyDraft = await api(request, gateway, token, 'GET', root);
  expect(emptyDraft.sources).toEqual([]);
  const uploaded = await post(shape);
  const uploadedBody = await uploaded.text();
  expect(uploaded.status(), uploadedBody.slice(0, 500)).toBe(200);
  const current = await api(request, gateway, token, 'GET', root);
  expect(current).toMatchObject({
    draft_rev: '2',
    selected: 0,
    channel_id: null,
  });
  expect(current.sources).toHaveLength(1);
  const source = current.sources[0];
  expect(source).toMatchObject({
    entries: 100_000,
    digest: createHash('sha256').update(project).digest('hex'),
  });
  const began = performance.now();
  const inventory = await api(
    request,
    gateway,
    token,
    'POST',
    `${root}/inventory`,
    {
      expected_draft_rev: '2',
      source_id: source.source_id,
      device_ref: 'station',
    },
  );
  const inventoryMs = performance.now() - began;
  expect(inventory).toMatchObject({
    counts: { new: 100_000 },
    unseen: 0,
    draft_rev: '2',
    installed_revision: null,
    source_id: source.source_id,
  });
  const filtered = `${root}/entries?draft_rev=2&source_id=${
    source.source_id
  }&inventory_id=${inventory.inventory_id}&disposition=new`;
  const front = await api(request, gateway, token, 'GET', filtered);
  expect(front.entries.length).toBeLessThanOrEqual(64);
  expect(front.entries[0]).toMatchObject({
    ordinal: 1,
    assessment: {
      category: 'new',
      existing_id: null,
      reason: 'new_coordinate',
    },
  });
  const next = await api(
    request,
    gateway,
    token,
    'GET',
    `${filtered}&cursor=${encodeURIComponent(front.cursor)}`,
  );
  expect(next.entries[0].ordinal).toBe(front.entries.length + 1);
  const final = await api(
    request,
    gateway,
    token,
    'GET',
    `${filtered}&search=Status%20100000`,
  );
  expect(final.entries).toMatchObject([
    { ordinal: 100_000, assessment: { category: 'new' } },
  ]);
  const altered = await request.get(
    `${gateway.origin}/api${filtered.replace(
      'disposition=new',
      'disposition=conflict',
    )}&cursor=${encodeURIComponent(front.cursor)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
    },
  );
  expect(altered.status()).toBe(409);
  const beforeSelection = performance.now();
  await api(request, gateway, token, 'POST', `${root}/selections`, {
    expected_draft_rev: '2',
    source_id: source.source_id,
    filter: {
      purpose: 'point',
      inventory_id: inventory.inventory_id,
      disposition: 'new',
    },
    except: [1, 99_999],
    intent: 'add',
    choice: { device_ref: 'station' },
  });
  console.info(
    'DIRECTORY_MEASURE',
    JSON.stringify({
      inventoryMs,
      selectionMs: performance.now() - beforeSelection,
      items: 100_000,
    }),
  );
  const chosen = await api(request, gateway, token, 'GET', root);
  expect(chosen.selected).toBe(99_998);
  const rejectedFilter = await request.get(
    `${gateway.origin}/api${filtered.replace('draft_rev=2', 'draft_rev=3')}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
    },
  );
  expect(rejectedFilter.status()).toBe(409);
  const page = await api(
    request,
    gateway,
    token,
    'GET',
    `${root}/entries?draft_rev=3&source_id=${source.source_id}&search=Status%20100000&selected_only=true`,
  );
  expect(page.entries).toHaveLength(1);
  expect(page.entries[0]).toMatchObject({
    ordinal: 100_000,
    key: 'si_100000',
    configuration: { ioa: 100_000, typeId: 1 },
  });
  expect(await api(request, gateway, token, 'GET', '/channel/list')).toEqual(
    [],
  );
});

test('commissioning uses the actual SCL original before a channel or IEC driver exists', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  const bytes = await readFile(
    resolve(
      import.meta.dirname,
      '../../../../../ng-gateway-protocols/iec61850/tests/fixtures/scl/engineering.scd',
    ),
  );
  const original = createHash('sha256').update(bytes).digest('hex');
  const response = await request.post(
    `${gateway.origin}/api/engineering/iec61850/assets`,
    {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
        Origin: gateway.origin,
      },
      multipart: {
        file: { name: 'test.scd', mimeType: 'application/xml', buffer: bytes },
      },
    },
  );
  expect(response.status(), await response.text()).toBe(201);
  const draft = await api(
    request,
    gateway,
    token,
    'POST',
    '/commissioning/drafts',
    { request_id: randomUUID(), protocol: 'iec61850' },
  );
  const root = `/commissioning/drafts/${draft.draft_id}`;
  await api(request, gateway, token, 'POST', `${root}/sources`, {
    expected_draft_rev: draft.draft_rev,
    label: 'test.scd',
    asset_digest: original,
  });
  const current = await api(request, gateway, token, 'GET', root);
  expect(current.sources).toHaveLength(1);
  expect(current.sources[0]).toMatchObject({
    kind: 'scl',
    digest: original,
    asset_digest: original,
    entries: 1,
  });
  const directory = await api(
    request,
    gateway,
    token,
    'GET',
    `${root}/entries?source_id=${current.sources[0].source_id}&draft_rev=2`,
  );
  expect(directory.entries[0]).toMatchObject({
    label: 'IED1',
    purpose: 'device',
    configuration: {
      logical_devices: 1,
      access_points: 2,
      reports: 2,
      goose: 1,
    },
  });
  expect(await api(request, gateway, token, 'GET', '/driver/list')).toEqual([]);
  expect(await api(request, gateway, token, 'GET', '/channel/list')).toEqual(
    [],
  );
});

test('commissioning persists a channel-free source, rejects stale pages and retains explicit selections across restart', async ({
  gateway,
  request,
}) => {
  const { token, password } = await initializeAdmin(request, gateway);
  const start = {
    request_id: randomUUID(),
    protocol: 'iec104',
    devices: [
      {
        local_ref: 'station',
        name: 'Station',
        device_type: 'RTU',
        driver_config: { ca: 4660 },
      },
    ],
  };
  const prefix = '/commissioning/drafts';
  const created = await api(request, gateway, token, 'POST', prefix, start);
  expect(created.draft_rev).toBe('1');
  expect(await api(request, gateway, token, 'POST', prefix, start)).toEqual(
    created,
  );
  const root = `${prefix}/${created.draft_id}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    'X-Gateway-Contract': 'boot',
    Origin: gateway.origin,
  };
  const post = async (path: string, data: unknown) =>
    request.post(`${gateway.origin}/api${path}`, { headers, data });
  const source = {
    expected_draft_rev: '1',
    label: 'Station list',
    project: JSON.stringify({
      protocol: 'iec104',
      points: [100, 101, 110].map((ioa) => ({
        name: `Status ${ioa}`,
        key: `si_${ioa}`,
        data_type: 0,
        device: '4660',
        driver_config: { ioa, typeId: 1 },
      })),
    }),
  };
  const rejected = await post(`${root}/sources`, { ...source, observed: true });
  expect([400, 422]).toContain(rejected.status());
  const uploaded = await api(
    request,
    gateway,
    token,
    'POST',
    `${root}/sources`,
    source,
  );
  expect(uploaded.draft_rev).toBe('2');
  const current = await api(request, gateway, token, 'GET', root);
  expect(current.sources).toHaveLength(1);
  expect(current.sources[0]).toMatchObject({ kind: 'engineering', entries: 3 });
  const sourceId = current.sources[0].source_id;
  const entries = `${root}/entries?source_id=${sourceId}&draft_rev=2&count=2`;
  const page = await api(request, gateway, token, 'GET', entries);
  expect(page.entries.map((row: { ordinal: number }) => row.ordinal)).toEqual([
    1, 2,
  ]);
  expect(page.entries[0].sample).toBeNull();
  const next = `${entries}&cursor=${page.cursor}`;
  const last = await api(request, gateway, token, 'GET', next);
  expect(last.entries[0].native_id).toBe('4660:110:1');
  expect(last.cursor).toBeNull();
  const rejectedCursor = await request.get(
    `${gateway.origin}/api${next}&search=110`,
    { headers },
  );
  expect(rejectedCursor.status()).toBe(409);
  const selected = await api(
    request,
    gateway,
    token,
    'POST',
    `${root}/selections`,
    {
      expected_draft_rev: '2',
      source_id: sourceId,
      filter: { purpose: 'point' },
      except: [1],
      intent: 'add',
      choice: { device_ref: 'station' },
    },
  );
  expect(selected.draft_rev).toBe('3');
  for (const devices of [
    [],
    [{ ...start.devices[0], driver_config: { ca: 8888 } }],
  ]) {
    const rejected = await request.patch(`${gateway.origin}/api${root}`, {
      headers,
      data: { expected_draft_rev: '3', devices },
    });
    expect(rejected.status()).toBe(409);
  }
  const draftBeforeEdit = await api(request, gateway, token, 'GET', root);
  expect(draftBeforeEdit.devices[0].driver_config).toEqual({ ca: 4660 });
  const conflictingSource = await post(`${root}/sources`, source);
  expect(conflictingSource.status()).toBe(409);
  const oldCursor = await request.get(`${gateway.origin}/api${next}`, {
    headers,
  });
  expect(oldCursor.status()).toBe(409);
  expect(await api(request, gateway, token, 'GET', '/channel/list')).toEqual(
    [],
  );
  await gateway.restart();
  const renewed = await loginAdmin(request, gateway, password);
  const recovered = await api(request, gateway, renewed, 'GET', root);
  expect(recovered).toMatchObject({
    draft_rev: '3',
    selected: 2,
    change_id: null,
  });
  const selection = await api(
    request,
    gateway,
    renewed,
    'GET',
    `${root}/entries?source_id=${sourceId}&draft_rev=3&selected_only=true`,
  );
  expect(
    selection.entries.map((row: { ordinal: number }) => row.ordinal),
  ).toEqual([2, 3]);
  expect(await api(request, gateway, renewed, 'GET', '/channel/list')).toEqual(
    [],
  );
  await api(
    request,
    gateway,
    renewed,
    'DELETE',
    `${root}?expected_draft_rev=3`,
  );
  for (const scope of ['recent', 'editable']) {
    const listing = await api(
      request,
      gateway,
      renewed,
      'GET',
      `${prefix}?scope=${scope}`,
    );
    expect(listing).toEqual({ items: [], cursor: null });
  }
  const hidden = await request.get(`${gateway.origin}/api${root}`, {
    headers: { ...headers, Authorization: `Bearer ${renewed}` },
  });
  expect(hidden.status()).toBe(404);
});

test('commissioning publishes exactly 500 + 2 points, rolls back interrupted writes, and associates address changes only by choice', async ({
  gateway,
  request,
}) => {
  test.setTimeout(120_000);
  const { password, token } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_iec104',
  );
  let bearer = token;
  const get = (path: string) => api(request, gateway, bearer, 'GET', path);
  const post = (path: string, data: unknown) =>
    api(request, gateway, bearer, 'POST', path, data);
  const submitRaw = (data: unknown) =>
    request.post(`${gateway.origin}/api/commissioning/changes`, {
      headers: {
        Authorization: `Bearer ${bearer}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
      data,
    });
  const [driver] = await get('/driver/list');
  const channel = channelCreateRequest({
    name: 'Engineering station',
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
      port: 2404,
      autoStartupGeneralInterrogation: false,
    },
  });
  const station = {
    local_ref: 'rtu',
    name: 'Station A',
    device_type: 'RTU',
    driver_config: { ca: 4660 },
  };
  async function stage(
    ioas: number[],
    installed?: { channel_id: number; device_id: number },
  ) {
    const draft = await post('/commissioning/drafts', {
      request_id: randomUUID(),
      protocol: 'iec104',
      ...(installed ?? { channel }),
      devices: [{ ...station, device_id: installed?.device_id }],
    });
    const root = `/commissioning/drafts/${draft.draft_id}`;
    await post(`${root}/sources`, {
      expected_draft_rev: '1',
      label: 'Station engineering source',
      project: JSON.stringify({
        protocol: 'iec104',
        points: ioas.map((ioa) => ({
          name: `Field ${ioa}`,
          key: `raw_${ioa}`,
          data_type: 3,
          device: '4660',
          driver_config: { ioa, typeId: 11 },
        })),
      }),
    });
    const importedDraft = await get(root);
    const source = importedDraft.sources[0].source_id;
    await post(`${root}/selections`, {
      expected_draft_rev: '2',
      source_id: source,
      filter: { purpose: 'point' },
      intent: 'add',
      choice: { device_ref: 'rtu' },
    });
    return { root, source };
  }
  function acknowledge(review: {
    draft_id: string;
    draft_rev: string;
    preview_digest: string;
    preview_id: string;
    reconnect_channels: number[];
  }) {
    return {
      change_id: randomUUID(),
      draft_id: review.draft_id,
      draft_rev: review.draft_rev,
      preview_digest: review.preview_digest,
      preview_id: review.preview_id,
      confirmed_reconnect_channels: review.reconnect_channels,
    };
  }
  const compare = (
    candidate: { draft_id: string; draft_rev: string; preview_id: string },
    category: string,
    cursor?: string,
  ) => {
    const params = new URLSearchParams({
      draft_rev: candidate.draft_rev,
      preview_id: candidate.preview_id,
      category,
    });
    if (cursor) params.set('cursor', cursor);
    return `/commissioning/drafts/${candidate.draft_id}/comparison?${params}`;
  };
  const changes = '/commissioning/changes';
  const original = await stage(Array.from({ length: 500 }, (_, i) => i + 1));
  await post(`${original.root}/selections`, {
    expected_draft_rev: '3',
    source_id: original.source,
    ordinals: [1],
    intent: 'add',
    choice: {
      device_ref: 'rtu',
      name: 'Site pressure',
      key: 'pressure',
      scale: 0.25,
      offset: -2,
      unit: 'kPa',
    },
  });
  const first = await post(`${original.root}/preview`, {
    expected_draft_rev: '4',
  });
  expect(first).toMatchObject({
    can_publish: true,
    activation: 'disabled',
    new_devices: 1,
    new_points: 500,
    control_targets: 0,
    retained: 0,
    unobserved: 500,
    conflict_count: 0,
  });
  expect(await get('/channel/list')).toEqual([]);
  expect(first.breakdown).toEqual({ added: 500, scope: 2 });
  const initial = await get(compare(first, 'added'));
  expect(initial).toMatchObject({
    total: 500,
    start: 0,
    category: 'added',
    preview_id: first.preview_id,
    draft_rev: '4',
  });
  expect(initial.items[0]).toMatchObject({
    existing_id: null,
    previous: null,
    current: null,
    adopted: null,
    offered: { key: 'raw_1', name: 'Field 1', native_id: '4660:1:11' },
    proposed: {
      name: 'Site pressure',
      key: 'pressure',
      transform_scale: 0.25,
      transform_offset: -2,
      unit: 'kPa',
    },
  });
  expect(initial.items.length).toBeLessThanOrEqual(64);
  expect(initial.cursor).toBeTruthy();
  const wrong = await request.get(
    `${gateway.origin}/api${compare(first, 'scope', initial.cursor)}`,
    {
      headers: {
        Authorization: `Bearer ${bearer}`,
        'X-Gateway-Contract': 'boot',
      },
    },
  );
  expect(wrong.status(), await wrong.text()).toBe(409);
  let cursor = initial.cursor;
  const all = [...initial.items];
  while (cursor) {
    const next = await get(compare(first, 'added', cursor));
    expect(next.start).toBe(all.length);
    all.push(...next.items);
    cursor = next.cursor;
  }
  expect(all.map((row) => row.source.ordinal)).toEqual(
    Array.from({ length: 500 }, (_, i) => i + 1),
  );
  const submit = acknowledge(first);
  const database = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
  );
  try {
    database.exec(
      "CREATE TRIGGER interrupt_commission BEFORE INSERT ON configuration_change BEGIN SELECT RAISE(ABORT,'controlled interruption'); END",
    );
    const interrupted = await submitRaw(submit);
    expect(
      interrupted.status(),
      await interrupted.text(),
    ).toBeGreaterThanOrEqual(400);
    expect(
      database
        .prepare(
          'SELECT (SELECT count(*) FROM channel) AS channels,(SELECT count(*) FROM device) AS devices,(SELECT count(*) FROM point) AS points,(SELECT count(*) FROM channel_revision) AS revisions,(SELECT count(*) FROM configuration_change) AS changes',
        )
        .get(),
    ).toEqual({ channels: 0, devices: 0, points: 0, revisions: 0, changes: 0 });
    database.exec('DROP TRIGGER interrupt_commission');
    // Rewriting the leaf checksum as well as the displayed decision must still fail.
    const fragment = database
      .prepare(
        "SELECT body FROM commissioning_comparison WHERE preview_id=? AND category='added' AND start=0",
      )
      .get(first.preview_id);
    if (typeof fragment?.body !== 'string')
      throw new Error('Missing comparison page');
    const content = JSON.parse(fragment.body);
    content[0].proposed.key = 'wrong';
    const forge = (text: string) =>
      database
        .prepare(
          "UPDATE commissioning_comparison SET body=?,digest=? WHERE preview_id=? AND category='added' AND start=0",
        )
        .run(
          text,
          createHash('sha256').update(text).digest(),
          first.preview_id,
        );
    forge(JSON.stringify(content));
    const wrongPage = await submitRaw(submit);
    expect(wrongPage.status(), await wrongPage.text()).toBe(409);
    forge(fragment.body);
    // Same row count and source metadata, different native target. Neither the client
    // digest nor the outer file digest alone can authorize it.
    const one = database
      .prepare(
        'SELECT descriptor FROM commissioning_candidate WHERE source_id=? AND ordinal=500',
      )
      .get(original.source);
    if (typeof one?.descriptor !== 'string')
      throw new Error('missing frozen descriptor');
    const substitute = database.prepare(
      'UPDATE commissioning_candidate SET descriptor=? WHERE source_id=? AND ordinal=500',
    );
    const changed = JSON.parse(one.descriptor);
    changed.configuration.ioa = 815;
    changed.native_id = '4660:815:11';
    substitute.run(JSON.stringify(changed), original.source);
    const tampered = await submitRaw(submit);
    expect(tampered.status(), await tampered.text()).toBe(409);
    substitute.run(one.descriptor, original.source);
    expect(await get('/channel/list')).toEqual([]);
  } finally {
    database.close();
  }
  const receipt = await post(changes, submit);
  expect(receipt.channels).toMatchObject([
    { target_revision: '1', desired: '1', applied: '1', state: 'disabled' },
  ]);
  expect(await post(changes, submit)).toEqual(receipt);
  const changedPreview = await submitRaw({
    ...submit,
    preview_id: randomUUID(),
  });
  expect(changedPreview.status()).toBe(409);
  const channelId = receipt.channels[0].channel_id;
  const [device] = await get(`/channel/${channelId}/sub-devices`);
  const scope = { channel_id: channelId, device_id: device.id };
  const siteAction = {
    target: { kind: 'parameters' as const },
    device_id: device.id,
    name: 'Site command',
    command: 'old_action',
    inputs: [
      {
        name: 'Set',
        key: 'set',
        data_type: 3,
        required: true,
        default_value: null,
        max_value: null,
        min_value: null,
        transform_data_type: null,
        transform_scale: null,
        transform_offset: null,
        transform_negate: false,
        driver_config: { ioa: 501, typeId: 49 },
      },
    ],
  };
  const incomplete = await request.post(
    await currentProposal(request, gateway, bearer, 'action', channelId),
    {
      headers: {
        Authorization: `Bearer ${bearer}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
      data: siteAction,
    },
  );
  expect(incomplete.status()).toBe(422);
  expect(await incomplete.text()).toContain('explicit command binding');
  expect(await get('/action/list')).toEqual([]);
  await publishFixture(request, gateway, bearer, 'POST', '/action', {
    ...siteAction,
    inputs: siteAction.inputs.map((input) => ({
      ...input,
      driver_config: { ...input.driver_config, controlMode: 'direct' },
    })),
  });
  const actions = await get('/action/list');
  const before = await get('/point/list');
  expect(before).toHaveLength(500);
  const pressure = before.find(
    (row: { key: string }) => row.key === 'pressure',
  );
  expect(pressure).toMatchObject({
    name: 'Site pressure',
    transform_scale: 0.25,
    transform_offset: -2,
    unit: 'kPa',
  });
  const plus = await stage([1, 501, 510], scope);
  const assessment = await post(`${plus.root}/inventory`, {
    expected_draft_rev: '3',
    source_id: plus.source,
    device_ref: 'rtu',
  });
  expect(assessment).toMatchObject({
    installed_revision: '2',
    unseen: 500,
    counts: { site: 1, new: 2 },
  });
  const compared = `${plus.root}/entries?draft_rev=3&source_id=${
    plus.source
  }&inventory_id=${assessment.inventory_id}`;
  const priorFields = await get(`${compared}&disposition=site`);
  expect(priorFields.entries).toMatchObject([
    { ordinal: 1, assessment: { category: 'site', existing_id: pressure.id } },
  ]);
  const addedFields = await get(`${compared}&disposition=new`);
  expect(
    addedFields.entries.map((value: { ordinal: number }) => value.ordinal),
  ).toEqual([2, 3]);
  const addition = await post(`${plus.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(addition).toMatchObject({
    new_points: 2,
    retained: 501,
    removed: 0,
    changed: 0,
    can_publish: true,
    unobserved: 2,
  });
  expect(addition.breakdown).toMatchObject({
    added: 2,
    retained: 1,
    unseen: 499,
    outside: 1,
    scope: 2,
  });
  const reviewed = await get(compare(addition, 'retained'));
  expect(reviewed.items).toMatchObject([
    {
      key: 'pressure',
      reason: 'kept_site_fields',
      existing_id: pressure.id,
      previous: { source_id: original.source, ordinal: 1 },
      source: { source_id: plus.source, ordinal: 1 },
      adopted: { name: 'Field 1', key: 'raw_1' },
      current: {
        name: 'Site pressure',
        key: 'pressure',
        transform_scale: 0.25,
      },
      offered: { name: 'Field 1', key: 'raw_1' },
      proposed: { name: 'Site pressure', key: 'pressure', unit: 'kPa' },
    },
  ]);
  const outsideView = await get(compare(addition, 'outside'));
  expect(outsideView.items).toMatchObject([
    { kind: 'action', key: 'old_action' },
  ]);
  const accepted = acknowledge(addition);
  const unapprovedReconnect = await submitRaw({
    ...accepted,
    confirmed_reconnect_channels: [channelId],
  });
  expect(unapprovedReconnect.status()).toBe(409);
  const result = await post(changes, accepted);
  expect(result.channels[0]).toMatchObject({
    desired: '3',
    target_revision: '3',
    applied: '3',
    state: 'disabled',
  });
  const after = await get('/point/list');
  expect(after).toHaveLength(502);
  const sorted = (rows: { id: number }[]) =>
    [...rows].toSorted((a, b) => a.id - b.id);
  expect(sorted(after).slice(0, 500)).toEqual(sorted(before));
  expect(await get('/action/list')).toEqual(actions);
  const identical = await stage([501], scope);
  const unchanged = await post(`${identical.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(unchanged).toMatchObject({
    can_publish: false,
    new_points: 0,
    retained: 503,
  });
  const emptyChange = await submitRaw(acknowledge(unchanged));
  expect(emptyChange.status()).toBe(409);
  const moved = await stage([600], scope);
  expect(
    await post(`${moved.root}/preview`, { expected_draft_rev: '3' }),
  ).toMatchObject({ new_points: 1, changed: 0, removed: 0 });
  await post(`${moved.root}/selections`, {
    expected_draft_rev: '3',
    source_id: moved.source,
    ordinals: [1],
    intent: 'associate',
    choice: { device_ref: 'rtu', existing_id: pressure.id },
  });
  const association = await post(`${moved.root}/preview`, {
    expected_draft_rev: '4',
  });
  expect(association).toMatchObject({ new_points: 0, changed: 1, removed: 0 });
  const associationView = await get(compare(association, 'changed'));
  expect(associationView.items).toMatchObject([
    {
      previous: { source_id: plus.source, ordinal: 1 },
      source: { source_id: moved.source, ordinal: 1 },
      adopted: { native_id: '4660:1:11' },
      offered: { native_id: '4660:600:11' },
      current: { native_id: '4660:1:11', driver_config: { ioa: 1 } },
      proposed: {
        native_id: '4660:600:11',
        driver_config: { ioa: 600 },
        access_mode: 0,
        key: 'pressure',
      },
    },
  ]);
  const fromOld = await stage([1], scope);
  await post(changes, acknowledge(association));
  await gateway.restart();
  bearer = await loginAdmin(request, gateway, password);
  const historical = await get(`${changes}/${accepted.change_id}`);
  expect(historical.channels[0]).toMatchObject({
    desired: '4',
    target_revision: '3',
    applied: '4',
  });
  const restored = await get('/point/list');
  expect(restored).toHaveLength(502);
  expect(
    restored.find((row: { id: number }) => row.id === pressure.id),
  ).toMatchObject({
    key: 'pressure',
    name: 'Site pressure',
    transform_scale: 0.25,
    transform_offset: -2,
    unit: 'kPa',
    driver_config: { ioa: 600, typeId: 11 },
    access_mode: 0,
  });
  expect(await get('/action/list')).toEqual(actions);

  // The previously selected address is no longer an unassigned new IOA.
  const retired = await post(`${fromOld.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(retired).toMatchObject({
    can_publish: false,
    conflict_count: 1,
    new_points: 0,
  });
  const conflictView = await get(compare(retired, 'conflict'));
  expect(conflictView.items[0].reason).toBe('concurrent_binding_conflict');
  const disjoint = await stage([600], scope);
  const competing = await stage([600], scope);
  async function override(
    root: string,
    source: string,
    fields: Record<string, unknown>,
  ) {
    await post(`${root}/selections`, {
      expected_draft_rev: '3',
      source_id: source,
      ordinals: [1],
      intent: 'add',
      choice: { device_ref: 'rtu', ...fields },
    });
  }
  await override(disjoint.root, disjoint.source, { offset: -6 });
  await override(competing.root, competing.source, {
    scale: 0.5,
    name: 'Room pressure',
    negate: true,
  });
  const analysis = await post(`${disjoint.root}/inventory`, {
    expected_draft_rev: '4',
    source_id: disjoint.source,
    device_ref: 'rtu',
  });
  expect(analysis).toMatchObject({
    installed_revision: '4',
    unseen: 502,
    counts: { site: 1 },
  });
  const prepare = await post(`${disjoint.root}/preview`, {
    expected_draft_rev: '4',
  });
  const other = await post(`${competing.root}/preview`, {
    expected_draft_rev: '4',
  });
  expect(prepare).toMatchObject({
    can_publish: true,
    base_revision: '4',
    desired: '4',
    changed: 1,
  });
  expect(other).toMatchObject({ can_publish: true, conflict_count: 0 });
  const update = {
    id: pressure.id,
    device_id: device.id,
    key: 'pressure',
    type: pressure.type,
    data_type: 3,
    access_mode: 0,
    name: 'Main pressure',
    transform_negate: false,
    transform_scale: 0.1,
    driver_config: { ioa: 600, typeId: 11 },
  };
  expect(
    await publishFixture(request, gateway, bearer, 'PUT', '/point', update),
  ).toHaveProperty('change_id');
  const obsolete = await request.get(
    `${gateway.origin}/api${disjoint.root}/entries?draft_rev=4&source_id=${
      disjoint.source
    }&inventory_id=${analysis.inventory_id}`,
    {
      headers: {
        Authorization: `Bearer ${bearer}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
    },
  );
  expect(obsolete.status()).toBe(409);
  const staleHead = await submitRaw(acknowledge(prepare));
  expect(staleHead.status()).toBe(409);
  const firstSubmission = await submitRaw(acknowledge(other));
  expect(firstSubmission.status()).toBe(409);
  const merged = await post(`${disjoint.root}/preview`, {
    expected_draft_rev: '4',
  });
  expect(merged).toMatchObject({
    can_publish: true,
    desired: '5',
    base_revision: '4',
    changed: 1,
    conflict_count: 0,
  });
  const mergedView = await get(compare(merged, 'changed'));
  expect(mergedView.items[0]).toMatchObject({
    base: {
      name: 'Site pressure',
      transform_scale: 0.25,
      transform_offset: -2,
    },
    current: {
      name: 'Main pressure',
      transform_scale: 0.1,
      transform_offset: -2,
    },
    proposed: {
      name: 'Main pressure',
      transform_scale: 0.1,
      transform_offset: -6,
    },
  });
  const clashes = await post(`${competing.root}/preview`, {
    expected_draft_rev: '4',
  });
  expect(clashes).toMatchObject({
    can_publish: false,
    desired: '5',
    base_revision: '4',
    conflict_count: 1,
  });
  const conflictingFields = await get(compare(clashes, 'conflict'));
  const collision = conflictingFields.items[0];
  expect(collision).toMatchObject({
    reason: 'concurrent_field_conflict',
    overlaps: ['name', 'transform_scale'],
    existing_id: pressure.id,
    base: { name: 'Site pressure', transform_scale: 0.25 },
    current: { name: 'Main pressure', transform_scale: 0.1 },
    proposed: { name: 'Room pressure', transform_scale: 0.5 },
  });
  const decision = (preview_id: string) => ({
    expected_draft_rev: '4',
    source_id: competing.source,
    ordinals: [1],
    intent: 'resolve',
    resolution: {
      preview_id,
      start: 0,
      point_id: pressure.id,
      installed: ['name'],
      proposed: ['transform_scale'],
    },
  });
  const resolveRaw = (input: unknown) =>
    request.post(`${gateway.origin}/api${competing.root}/selections`, {
      headers: {
        Authorization: `Bearer ${bearer}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
      data: input,
    });
  const pending = decision(clashes.preview_id);
  const wrongConflict = await resolveRaw({
    ...pending,
    resolution: { ...pending.resolution, installed: [] },
  });
  expect(wrongConflict.status()).toBe(422);
  const wrongVersion = await resolveRaw({
    ...pending,
    resolution: { ...pending.resolution, point_id: pressure.id + 1 },
  });
  expect(wrongVersion.status()).toBe(409);
  const mergedChange = await post(changes, acknowledge(merged));
  expect(mergedChange.channels[0]).toMatchObject({
    desired: '6',
    applied: '6',
  });
  // A choice made against head 5 cannot overwrite fields after head 6.
  const expiredDecision = await resolveRaw(pending);
  expect(expiredDecision.status()).toBe(409);
  const fresh = await post(`${competing.root}/preview`, {
    expected_draft_rev: '4',
  });
  expect(fresh).toMatchObject({
    can_publish: false,
    desired: '6',
    base_revision: '4',
    conflict_count: 1,
  });
  const staleDecision = await resolveRaw(pending);
  expect(staleDecision.status()).toBe(409);
  const resolved = await post(
    `${competing.root}/selections`,
    decision(fresh.preview_id),
  );
  expect(resolved.draft_rev).toBe('5');
  const supersededChange = await submitRaw(acknowledge(fresh));
  expect(supersededChange.status()).toBe(409);
  const final = await post(`${competing.root}/preview`, {
    expected_draft_rev: '5',
  });
  expect(final).toMatchObject({
    can_publish: true,
    desired: '6',
    base_revision: '4',
    conflict_count: 0,
    changed: 1,
  });
  const finalView = await get(compare(final, 'changed'));
  const decisionRow = finalView.items[0];
  expect(decisionRow).toMatchObject({
    proposed: {
      name: 'Main pressure',
      transform_negate: true,
      transform_scale: 0.5,
      transform_offset: -6,
    },
    choice: {
      reconciled: {
        point_id: pressure.id,
        revision: '6',
        fields: ['transform_scale'],
      },
    },
  });
  const finalChange = await post(changes, acknowledge(final));
  expect(finalChange.channels[0]).toMatchObject({
    desired: '7',
    applied: '7',
  });
  const last = await get('/point/list');
  expect(last).toHaveLength(502);
  expect(
    last.find((row: { id: number }) => row.id === pressure.id),
  ).toMatchObject({
    key: 'pressure',
    name: 'Main pressure',
    transform_scale: 0.5,
    transform_offset: -6,
    transform_negate: true,
    unit: 'kPa',
    driver_config: { ioa: 600, typeId: 11 },
    access_mode: 0,
  });
  expect(await get('/action/list')).toEqual(actions);

  const histories = `/commissioning/channels/${channelId}/versions`;
  const archive = await get(histories);
  expect(archive).toMatchObject({
    channel_id: channelId,
    head: '7',
    applied: '7',
  });
  expect(
    archive.versions.map((item: { revision: string }) => item.revision),
  ).toEqual(['7', '6', '5', '4', '3', '2', '1']);
  const drafts = '/commissioning/drafts';
  const rollback = (revision: string, head: string) => ({
    request_id: randomUUID(),
    protocol: 'iec104',
    channel_id: channelId,
    restore: {
      expected_revision: head,
      from_revision: revision,
      content_sha256: archive.versions.find(
        (item: { revision: string }) => item.revision === revision,
      ).content_sha256,
    },
  });
  const raw = (path: string, data: unknown, method = 'POST') =>
    request.fetch(`${gateway.origin}/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${bearer}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
      data,
    });
  const proposal = rollback('1', '7');
  const wrongHash = await raw(drafts, {
    ...proposal,
    restore: {
      ...proposal.restore,
      content_sha256: archive.versions[0].content_sha256,
    },
  });
  expect(wrongHash.status(), await wrongHash.text()).toBe(409);
  const currentVersion = await raw(drafts, rollback('7', '7'));
  expect(currentVersion.status(), await currentVersion.text()).toBe(422);
  const started = await post(drafts, proposal);
  expect(await post(drafts, proposal)).toEqual(started);
  const destination = `${drafts}/${started.draft_id}`;
  expect(await get(destination)).toMatchObject({
    restored_from: '1',
    draft_rev: '1',
    selected: 0,
  });
  const changedScope = await raw(
    destination,
    { expected_draft_rev: '1', devices: [station] },
    'PATCH',
  );
  expect(changedScope.status(), await changedScope.text()).toBe(422);
  expect(await changedScope.text()).toContain(
    'a historical proposal can only be reviewed, confirmed or discarded',
  );
  const waiting = await post(drafts, rollback('3', '7'));
  const staleRestore = await post(`${drafts}/${waiting.draft_id}/preview`, {
    expected_draft_rev: '1',
  });
  const review = await post(`${destination}/preview`, {
    expected_draft_rev: '1',
  });
  expect(review).toMatchObject({
    restored_from: '1',
    base_revision: '7',
    desired: '7',
    retained: 499,
    changed: 1,
    removed: 3,
    control_targets: 1,
    can_publish: true,
    activation: 'disabled',
  });
  const removedView = await get(compare(review, 'removed'));
  expect(
    removedView.items.map((item: { key: string }) => item.key).toSorted(),
  ).toEqual(['old_action', 'raw_501', 'raw_510']);
  const changedView = await get(compare(review, 'changed'));
  expect(changedView.items).toMatchObject([
    {
      existing_id: pressure.id,
      current: {
        native_id: '4660:600:11',
        name: 'Main pressure',
        driver_config: { ioa: 600 },
      },
      proposed: {
        native_id: '4660:1:11',
        name: 'Site pressure',
        driver_config: { ioa: 1 },
      },
    },
  ]);
  const restoreSubmit = acknowledge(review);
  const wrongConfirmation = await submitRaw({
    ...restoreSubmit,
    confirmed_reconnect_channels: [channelId],
  });
  expect(wrongConfirmation.status()).toBe(409);
  expect(sorted(await get('/point/list'))).toEqual(sorted(last));
  expect(await get('/action/list')).toEqual(actions);
  const reversed = await post(changes, restoreSubmit);
  expect(reversed.channels).toMatchObject([
    { target_revision: '8', desired: '8', applied: '8', state: 'disabled' },
  ]);
  expect(await post(changes, restoreSubmit)).toEqual(reversed);
  const staleHistory = await submitRaw(acknowledge(staleRestore));
  expect(staleHistory.status()).toBe(409);
  const staleBase = await raw(`${drafts}/${waiting.draft_id}/preview`, {
    expected_draft_rev: '1',
  });
  expect(staleBase.status()).toBe(409);
  expect(sorted(await get('/point/list'))).toEqual(sorted(before));
  expect(await get('/action/list')).toEqual([]);
  const restoredDraft = await get(destination);
  expect(restoredDraft.sources).toMatchObject([
    { kind: 'revision', entries: 500 },
  ]);
  const forward = await post(drafts, rollback('7', '8'));
  const proceed = await post(`${drafts}/${forward.draft_id}/preview`, {
    expected_draft_rev: '1',
  });
  expect(proceed).toMatchObject({
    restored_from: '7',
    base_revision: '8',
    desired: '8',
    retained: 499,
    changed: 1,
    removed: 0,
    new_points: 2,
    new_actions: 1,
    control_targets: 1,
    can_publish: true,
    activation: 'disabled',
  });
  const installed = await post(changes, acknowledge(proceed));
  expect(installed.channels).toMatchObject([
    { target_revision: '9', desired: '9', applied: '9', state: 'disabled' },
  ]);
  await gateway.restart();
  bearer = await loginAdmin(request, gateway, password);
  const history = await get(histories);
  expect(history.versions.slice(0, 2)).toMatchObject([
    { revision: '9', restored_from: '7' },
    { revision: '8', restored_from: '1' },
  ]);
  expect(sorted(await get('/point/list'))).toEqual(sorted(last));
  expect(await get('/action/list')).toEqual(actions);
});
test('commissioning protects application membership, control grants and feedback when changing a read address', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_iec104',
  );
  await installNativeArtifact(
    request,
    gateway,
    token,
    'plugin',
    'ng_plugin_opcua_server',
  );
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const post = (path: string, data: unknown) =>
    api(request, gateway, token, 'POST', path, data);
  const raw = (path: string, data: unknown) =>
    request.post(`${gateway.origin}/api${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
      data,
    });
  const [driver] = await get('/driver/list');
  await publishFixture(
    request,
    gateway,
    token,
    'POST',
    '/channel',
    channelCreateRequest({
      name: 'Separated station scope',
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
        port: 2404,
        autoStartupGeneralInterrogation: false,
      },
    }),
  );
  const [channel] = await get('/channel/list');
  expect(await get(`/channel/${channel.id}/sub-devices`)).toEqual([]);
  const station = {
    local_ref: 'A',
    name: 'Station A',
    device_type: 'RTU',
    driver_config: { ca: 4660 },
  };
  const prepare = async (ioa: number, id?: number, numeric = false) => {
    const draft = await post('/commissioning/drafts', {
      protocol: 'iec104',
      request_id: randomUUID(),
      channel_id: channel.id,
      device_id: id,
      devices: id
        ? [{ ...station, device_id: id }]
        : [
            station,
            {
              ...station,
              local_ref: 'B',
              name: 'Station B',
              driver_config: { ca: 8888 },
            },
          ],
    });
    const root = `/commissioning/drafts/${draft.draft_id}`;
    await post(`${root}/sources`, {
      expected_draft_rev: '1',
      label: 'Engineering project',
      project: JSON.stringify({
        protocol: 'iec104',
        points: [
          {
            name: numeric ? 'Setpoint' : 'Switch state',
            key: numeric ? 'setpoint' : 'switch',
            data_type: numeric ? 3 : 0,
            device: '4660',
            driver_config: { ioa, typeId: numeric ? 11 : 1 },
          },
        ],
      }),
    });
    const currentSetup = await get(root);
    const source_id = currentSetup.sources[0].source_id;
    return {
      root,
      select: (expected_draft_rev: string, choice: unknown, intent = 'add') =>
        post(`${root}/selections`, {
          expected_draft_rev,
          source_id,
          ordinals: [1],
          intent,
          choice,
        }),
    };
  };
  const submit = (review: {
    draft_id: string;
    draft_rev: string;
    preview_digest: string;
    preview_id: string;
  }) => ({
    change_id: randomUUID(),
    preview_id: review.preview_id,
    preview_digest: review.preview_digest,
    draft_rev: review.draft_rev,
    draft_id: review.draft_id,
    confirmed_reconnect_channels: [],
  });
  const initial = await prepare(121);
  const binding = {
    device_ref: 'A',
    access_mode: 2,
    write_binding: { ioa: 780, typeId: 45, controlMode: 'direct' },
    feedback: [
      {
        point_key: 'switch',
        expected: { kind: 'written' },
        basis: 'source_good',
        require_change: true,
        stable_ms: 0,
        timeout_ms: 4000,
      },
    ],
  };
  const ungranted = await prepare(121);
  await ungranted.select('2', { ...binding, feedback: [] });
  expect(
    await post(`${ungranted.root}/preview`, { expected_draft_rev: '3' }),
  ).toMatchObject({ can_publish: true, new_points: 1, control_targets: 1 });
  await initial.select('2', binding);
  const review = await post(`${initial.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(review).toMatchObject({
    can_publish: true,
    new_devices: 2,
    new_points: 1,
    control_targets: 1,
  });
  const changes = '/commissioning/changes';
  await post(changes, submit(review));
  const devices = await get(`/channel/${channel.id}/sub-devices`);
  const [point] = await get('/point/list');
  expect(point).toMatchObject({
    key: 'switch',
    access_mode: 2,
    driver_config: { ioa: 121, typeId: 1, write: binding.write_binding },
  });
  const other = devices.find(
    (row: { id: number }) => row.id !== point.device_id,
  );
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const socket = listener.address();
  listener.close();
  await once(listener, 'close');
  if (!socket || typeof socket === 'string')
    throw new Error('Missing local OPC UA port');
  const bind = `127.0.0.1:${socket.port}`;
  const [plugin] = await get('/plugin/list');
  await post('/northward-app', {
    pluginId: plugin.id,
    name: 'Separate operator',
    config: {
      bind_addr: bind,
      advertised_endpoints: [`opc.tcp://${bind}/`],
      application_uri: 'urn:ng:commissioning:scope',
      product_uri: 'urn:ng:commissioning:scope-product',
      namespace_uri: 'urn:ng:station-a',
      trusted_client_certs: [],
      allow_no_security_endpoint: true,
      drop_policy: 'discard_oldest',
    },
    retryPolicy: {},
    queuePolicy: {
      latestCapacity: 128,
      latestMaxBytes: 4_194_304,
      deliveryMaxInFlight: 4,
      deliveryMaxPayloadBytes: 65_536,
      deliveryTimeoutMs: 5000,
      deliveryRetryMs: 1000,
    },
  });
  const [app] = await get('/northward-app/list');
  await post('/northward-sub', {
    app_id: app.id,
    all_devices: false,
    device_ids: [other.id],
    priority: 0,
  });
  const rights = await prepare(121, point.device_id);
  await rights.select('2', { ...binding, applications: [app.id] });
  const before = await raw(`${rights.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(before.status(), await before.text()).toBe(422);
  const subscriptionPage = await get(`/northward-sub/page?app_id=${app.id}`);
  const subscription = subscriptionPage.records[0];
  await api(request, gateway, token, 'PUT', '/northward-sub', {
    id: subscription.id,
    all_devices: false,
    device_ids: [point.device_id],
    priority: 1,
  });
  const scope = await post(`${rights.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(scope).toMatchObject({
    can_publish: true,
    control_targets: 1,
    applications: [
      {
        id: app.id,
        all_devices: false,
        name: 'Separate operator',
        enabled: true,
        revision: '1',
      },
    ],
  });
  await post(changes, submit(scope));
  const url = '/commissioning/control-access';
  const query = `${url}?channel_id=${channel.id}&device_id=${
    point.device_id
  }&operation=point_write&target_id=${point.id}`;
  const update = async (
    target: typeof point,
    name: string,
    extra: Record<string, unknown>,
  ) =>
    request.put(
      await currentProposal(request, gateway, token, 'point', channel.id),
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Gateway-Contract': 'boot',
          Origin: gateway.origin,
        },
        data: {
          id: target.id,
          device_id: target.device_id,
          name,
          key: target.key,
          type: target.type,
          data_type: target.data_type,
          access_mode: target.access_mode,
          transform_negate: target.transform_negate,
          driver_config: target.driver_config,
          ...extra,
        } satisfies Exclude<PointUpdateRequest, unknown[]>,
      },
    );
  const revise = async (name: string, extra: Record<string, unknown> = {}) => {
    const result = await update(point, name, extra);
    expect(result.status(), await result.text()).toBe(200);
    const body = await result.json();
    return body.data;
  };
  const renamed = await revise('Breaker display');
  expect(renamed).toMatchObject({
    control_targets: 0,
    retired_grants: 0,
    stale_feedback: 0,
    channels: [{ points: { changed: 1 } }],
  });
  const displayChange = await post(changes, submit(renamed));
  expect(displayChange.channels).toMatchObject([{ target_revision: '4' }]);
  const enabledSignals = await get('/point/list');
  expect(enabledSignals[0]).toMatchObject({
    name: 'Breaker display',
    id: point.id,
    key: 'switch',
  });
  const bounds = [{ min_value: 0 }, { max_value: 1 }];
  for (const change of bounds) {
    const rejected = await update(point, 'Breaker display', change);
    expect(rejected.status()).toBe(422);
    expect(await rejected.text()).toContain('invalid logical point range');
  }
  expect(await get('/point/list')).toEqual(enabledSignals);
  for (const change of [
    { unit: 'status' },
    { type: point.type === 0 ? 1 : 0 },
  ]) {
    const preview = await revise('Breaker display', change);
    expect(preview).toMatchObject({
      control_targets: 1,
      retired_grants: 1,
      stale_feedback: 1,
    });
  }
  const current = await get(query);
  expect(current).toMatchObject({
    feedback_stale: false,
    applications: [{ id: app.id, granted: true }],
  });
  const swap = await prepare(122, point.device_id);
  await swap.select(
    '2',
    { device_ref: 'A', existing_id: point.id },
    'associate',
  );
  const original = await post(`${swap.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(original).toMatchObject({
    can_publish: true,
    changed: 1,
    retired_grants: 1,
    stale_feedback: 1,
    control_targets: 1,
  });
  const summary = await get(
    `${swap.root}/comparison?draft_rev=3&category=scope&preview_id=${
      original.preview_id
    }`,
  );
  expect(summary.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reason: 'grant_retired',
        current: expect.objectContaining({ application_id: app.id }),
      }),
      expect.objectContaining({
        reason: 'feedback_stale',
        current: { point_id: point.id },
      }),
    ]),
  );
  await api(request, gateway, token, 'PUT', url, {
    channel_id: channel.id,
    device_id: point.device_id,
    operation: 'point_write',
    target_id: point.id,
    expected_digest: current.digest,
    applications: [],
    reason: 'Retire control before reconciling the address',
  });
  const staleGrant = await raw(changes, submit(original));
  expect(staleGrant.status()).toBe(409);
  const refreshed = await post(`${swap.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(refreshed).toMatchObject({
    retired_grants: 0,
    stale_feedback: 1,
    control_targets: 1,
  });
  await post(changes, submit(refreshed));
  const [kept] = await get('/point/list');
  expect(kept).toMatchObject({ id: point.id, key: 'switch', access_mode: 0 });
  expect(kept.driver_config).toEqual({ ioa: 122, typeId: 1 });

  // Restoring the exact writable object must not resurrect the application grant or the retired feedback rule.
  const versions = await get(`/commissioning/channels/${channel.id}/versions`);
  // v3 is the reviewed writable target. v4 renamed the label and v5 moved only the read side.
  expect(versions.head).toBe('5');
  const history = versions.versions.map(
    (item: { revision: string }) => item.revision,
  );
  expect(history.slice(0, 3)).toEqual(['5', '4', '3']);
  const recovered = await post('/commissioning/drafts', {
    request_id: randomUUID(),
    channel_id: channel.id,
    protocol: 'iec104',
    restore: {
      expected_revision: '5',
      from_revision: '3',
      content_sha256: versions.versions[2].content_sha256,
    },
  });
  const reverse = await post(
    `/commissioning/drafts/${recovered.draft_id}/preview`,
    { expected_draft_rev: '1' },
  );
  expect(reverse).toMatchObject({
    restored_from: '3',
    can_publish: true,
    changed: 1,
    control_targets: 1,
  });
  await post(changes, submit(reverse));
  expect(await get('/point/list')).toMatchObject([
    { id: point.id, access_mode: 2, driver_config: point.driver_config },
  ]);
  expect(await get(query)).toMatchObject({
    feedback_stale: true,
    applications: [{ id: app.id, granted: false }],
  });

  const db = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
    { readOnly: true },
  );
  try {
    expect(
      db
        .prepare('SELECT COUNT(*) AS n FROM control_exposure WHERE target_id=?')
        .get(point.id),
    ).toMatchObject({ n: 0 });
    expect(
      db
        .prepare('SELECT stale FROM feedback_definition WHERE point_id=?')
        .get(point.id),
    ).toMatchObject({ stale: 1 });
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM control_operation').get(),
    ).toMatchObject({ n: 0 });
  } finally {
    db.close();
  }

  // Only a numeric writer can exercise changes to engineering range limits.
  const numeric = await prepare(123, point.device_id, true);
  await numeric.select('2', {
    ...binding,
    applications: [app.id],
    feedback: binding.feedback.map((rule) => ({
      ...rule,
      point_key: 'setpoint',
    })),
    write_binding: { ioa: 781, typeId: 49, controlMode: 'direct' },
  });
  const selected = await post(`${numeric.root}/preview`, {
    expected_draft_rev: '3',
  });
  expect(selected).toMatchObject({
    can_publish: true,
    control_targets: 1,
    new_points: 1,
  });
  await post(changes, submit(selected));
  const updatedPoints = await get('/point/list');
  const setpoint = updatedPoints.find(
    (row: { key: string }) => row.key === 'setpoint',
  );
  expect(setpoint).toMatchObject({ access_mode: 2, data_type: 3 });
  for (const change of bounds) {
    const response = await update(setpoint, setpoint.name, change);
    expect(response.status(), await response.text()).toBe(200);
    const body = await response.json();
    expect(body.data).toMatchObject({
      control_targets: 1,
      retired_grants: 1,
      stale_feedback: 1,
    });
  }
});
test('two editors cannot replace a later revision and an interrupted response resolves to one edit after restart', async ({
  gateway,
  request,
}) => {
  const { token, password } = await initializeAdmin(request, gateway);
  let auth = token;
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_iec104',
  );
  const get = (path: string) => api(request, gateway, auth, 'GET', path);
  const post = (path: string, body: unknown) =>
    api(request, gateway, auth, 'POST', path, body);
  const raw = (method: string, path: string, body: unknown) =>
    request.fetch(`${gateway.origin}/api${path}`, {
      method,
      data: body,
      headers: {
        Authorization: `Bearer ${auth}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
    });
  const preview = (
    method: string,
    path: string,
    expected: string,
    payload: unknown,
  ) =>
    api(
      request,
      gateway,
      auth,
      method,
      `${path}?${new URLSearchParams({ expected, request_id: randomUUID() })}`,
      payload,
    );
  const approve = (row: CommissioningEditView) => ({
    draft_id: row.draft_id,
    draft_rev: row.draft_rev,
    preview_id: row.preview_id,
    preview_digest: row.preview_digest,
    change_id: randomUUID(),
    confirmed_reconnect_channels: row.reconnect_channels,
  });
  const changes = '/commissioning/changes';
  const [driver] = await get('/driver/list');
  const channel = channelCreateRequest({
    name: 'Concurrency station',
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
      port: 2404,
      autoStartupGeneralInterrogation: false,
    },
  });
  const plan = await preview('POST', '/channel', 'new', channel);
  expect(plan.channels).toMatchObject([
    { expected: null, target: '1', activation: 'disabled' },
  ]);
  expect(await get('/channel/list')).toEqual([]);
  const first = await post(changes, approve(plan));
  const id = first.channels[0].channel_id;
  const edit = await preview('POST', '/device', `${id}@1`, {
    channel_id: id,
    device_type: 'RTU',
    device_name: 'Station',
    driver_config: { ca: 4660 },
  });
  expect(edit.channels).toMatchObject([
    { expected: '1', devices: { added: 1 } },
  ]);
  const deviceChange = await post(changes, approve(edit));
  expect(deviceChange.channels[0].target_revision).toBe('2');
  const [device] = await get(`/channel/${id}/sub-devices`);
  const signal = {
    device_id: device.id,
    key: 'pressure',
    name: 'Pressure',
    type: 1,
    data_type: 3,
    access_mode: 0,
    transform_negate: false,
    transform_offset: 2,
    unit: 'kPa',
    driver_config: { ioa: 600, typeId: 11 },
  };
  const add = await preview('POST', '/point', `${id}@2`, signal);
  expect(add.channels).toMatchObject([{ points: { added: 1 } }]);
  await post(changes, approve(add));
  const [point] = await get('/point/list');
  const original = { ...signal, id: point.id };
  const openedCapacity = await get('/commissioning/options');
  const previousCapacity = openedCapacity.capacity;
  const noop = await raw(
    'PUT',
    `/point?${new URLSearchParams({
      expected: `${id}@3`,
      request_id: randomUUID(),
    })}`,
    { ...original, transform_scale: null },
  );
  expect(noop.status(), await noop.text()).toBe(409);
  expect(await noop.json()).toMatchObject({ error: 'ConfigurationUnchanged' });
  const currentCapacity = await get('/commissioning/options');
  expect(currentCapacity.capacity).toEqual(previousCapacity);
  const verifiedChannel = await get(`/channel/detail/${id}`);
  expect(verifiedChannel.configuration.desired_revision).toBe('3');
  const stale = { ...original, name: 'Other editor', transform_scale: null };
  const guarded = await preview('PUT', '/point', `${id}@3`, stale);
  const sameField = await preview('PUT', '/point', `${id}@3`, {
    ...original,
    transform_scale: 0.75,
  });
  const chosen = await preview('PUT', '/point', `${id}@3`, {
    ...original,
    transform_scale: 0.25,
  });
  const accepted = approve(chosen);
  const initialSignals = await get('/point/list');
  expect(initialSignals[0].transform_scale).toBeNull();
  const missingBaseline = await raw('PUT', '/point', stale);
  expect(missingBaseline.status()).toBe(400);
  const wrongReconnect = await raw('POST', changes, {
    ...accepted,
    confirmed_reconnect_channels: [id],
  });
  expect(wrongReconnect.status()).toBe(409);
  const db = new DatabaseSync(resolve(gateway.directory, 'data/ng-gateway.db'));
  try {
    db.exec(
      "CREATE TRIGGER interrupt_edit BEFORE INSERT ON configuration_change BEGIN SELECT RAISE(ABORT,'interrupt_edit');END;",
    );
    const interrupted = await raw('POST', changes, accepted);
    expect(interrupted.status(), await interrupted.text()).toBe(500);
    expect(
      db.prepare('SELECT transform_scale FROM point WHERE id=?').get(point.id),
    ).toMatchObject({ transform_scale: null });
    expect(
      db
        .prepare(
          'SELECT count(*) n FROM configuration_change WHERE change_id=?',
        )
        .get(accepted.change_id),
    ).toMatchObject({ n: 0 });
    db.exec('DROP TRIGGER interrupt_edit');
  } finally {
    db.close();
  }
  // The relay receives a real acknowledgement, then drops it before the HTTP client sees a byte.
  const upstream = new URL(gateway.origin);
  expect(upstream.hostname).toBe('127.0.0.1');
  let forwarded = 0;
  let lost = '';
  const relay = createServer((client) => {
    forwarded++;
    const server = createConnection({
      host: '127.0.0.1',
      port: Number(upstream.port),
    });
    client.setTimeout(15_000, () => client.destroy());
    client.once('error', () => server.destroy());
    client.once('close', () => server.destroy());
    server.once('error', () => client.destroy());
    server.once('data', (chunk) => {
      lost = chunk.toString('ascii').split('\r\n', 1)[0] ?? '';
      client.destroy();
      server.destroy();
    });
    client.pipe(server);
  });
  relay.maxConnections = 1;
  relay.listen(0, '127.0.0.1');
  await once(relay, 'listening');
  try {
    const address = relay.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing acknowledgement relay');
    await expect(
      request.post(`http://127.0.0.1:${address.port}/api${changes}`, {
        headers: {
          Authorization: `Bearer ${auth}`,
          'X-Gateway-Contract': 'boot',
          Origin: gateway.origin,
        },
        data: accepted,
        maxRetries: 0,
        timeout: 20_000,
      }),
    ).rejects.toThrow(/socket hang up|ECONNRESET|connection reset/i);
    expect(lost).toMatch(/^HTTP\/1\.1 200/);
    expect(forwarded).toBe(1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      relay.close((error) => (error ? reject(error) : resolve())),
    );
  }
  const receipt = await get(`${changes}/${accepted.change_id}`);
  expect(receipt.channels).toMatchObject([
    { channel_id: id, target_revision: '4', state: 'disabled' },
  ]);
  for (const other of [guarded, sameField]) {
    const rejected = await raw('POST', changes, approve(other));
    expect(rejected.status(), await rejected.text()).toBe(409);
  }
  const old = await raw(
    'PUT',
    `/point?request_id=${randomUUID()}&expected=${id}@3`,
    stale,
  );
  expect(old.status(), await old.text()).toBe(409);
  await gateway.restart();
  auth = await loginAdmin(request, gateway, password);
  expect(await post(changes, accepted)).toEqual(receipt);
  expect(await get('/point/list')).toMatchObject([
    {
      id: point.id,
      name: 'Pressure',
      transform_scale: 0.25,
      unit: 'kPa',
      transform_offset: 2,
    },
  ]);
  const rename = await preview('PUT', '/point', `${id}@4`, {
    ...original,
    name: 'Updated',
    unit: null,
    transform_offset: 0,
    transform_negate: false,
  });
  await post(changes, approve(rename));
  expect(await get('/point/list')).toMatchObject([
    {
      id: point.id,
      name: 'Updated',
      transform_scale: 0.25,
      transform_offset: 0,
      unit: null,
      transform_negate: false,
    },
  ]);
  const clear = await preview('PUT', '/point', `${id}@5`, {
    ...original,
    transform_scale: null,
  });
  await post(changes, approve(clear));
  expect(await get('/point/list')).toMatchObject([
    { id: point.id, transform_scale: null },
  ]);
  const versions = await get(`/commissioning/channels/${id}/versions`);
  expect(
    versions.versions.map((row: { revision: string }) => row.revision),
  ).toEqual(['6', '5', '4', '3', '2', '1']);
});
test('a published subset releases only unreferenced rows and resumes after a failed page and forced restart', async ({
  gateway,
  request,
}) => {
  const initial = await initializeAdmin(request, gateway);
  const password = initial.password;
  await installNativeArtifact(
    request,
    gateway,
    initial.token,
    'driver',
    'ng_driver_iec104',
  );
  await gateway.restart(undefined, () =>
    appendFileSync(
      resolve(gateway.directory, 'gateway.toml'),
      '\n[general.commissioning]\nmax_source_bytes=320000\n',
    ),
  );
  let token = await loginAdmin(request, gateway, password);
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const post = (path: string, data: unknown) =>
    api(request, gateway, token, 'POST', path, data);
  const [driver] = await get('/driver/list');
  const firstDraft = async (suffix: string) => {
    const draft = await post('/commissioning/drafts', {
      request_id: randomUUID(),
      protocol: 'iec104',
      channel: {
        name: `Budget ${suffix}`,
        driver_id: driver.id,
        collection_type: 0,
        period: null,
        report_type: 0,
        status: 1,
        connection_policy: {},
        driver_config: {
          host: '127.0.0.1',
          port: 2404,
          autoStartupGeneralInterrogation: false,
        },
      },
      devices: [
        {
          local_ref: 'station',
          name: `Unit ${suffix}`,
          device_type: 'RTU',
          driver_config: { ca: 4660 },
        },
      ],
    });
    const root = `/commissioning/drafts/${draft.draft_id}`;
    const project = JSON.stringify({
      protocol: 'iec104',
      points: Array.from({ length: 500 }, (_, i) => ({
        key: `field_${i + 1}`,
        name: `Signal ${i + 1}`,
        device: '4660',
        data_type: 3,
        driver_config: { ioa: i + 1, typeId: 11 },
      })),
    });
    await post(`${root}/sources`, {
      label: `Station ${suffix}`,
      expected_draft_rev: '1',
      project,
    });
    const initialSetup = await get(root);
    return { root, source: initialSetup.sources[0] };
  };
  const { root, source } = await firstDraft('A');
  expect(source).toMatchObject({
    entries: 500,
    retired: 0,
    kind: 'engineering',
  });
  const file = resolve(gateway.directory, 'data/ng-gateway.db');
  function read() {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const row = db
        .prepare(
          `SELECT entries,retired,charged_bytes,asset_digest,
        (SELECT count(*) FROM commissioning_candidate c WHERE c.source_id=s.source_id) AS remaining,
        length(cast(label as blob))+length(cast(scope as blob))+256+
          (SELECT coalesce(sum(length(cast(descriptor as blob))+2*length(cast(parent as blob))+
              2*length(cast(native_id as blob))+length(cast(label as blob))+128),0)
             FROM commissioning_candidate c WHERE c.source_id=s.source_id) AS independently_charged
        FROM commissioning_source s WHERE source_id=?`,
        )
        .get(source.source_id);
      expect(row?.charged_bytes).toBe(row?.independently_charged);
      expect(row?.asset_digest).toBe(source.asset_digest);
      return row;
    } finally {
      db.close();
    }
  }
  const start = read();
  expect(Number(start?.charged_bytes)).toBeGreaterThan(160_000);
  await post(`${root}/selections`, {
    expected_draft_rev: '2',
    source_id: source.source_id,
    ordinals: [1],
    intent: 'add',
    choice: { device_ref: 'station' },
  });
  const review = await post(`${root}/preview`, { expected_draft_rev: '3' });
  const change_id = randomUUID();
  const observer = new DatabaseSync(file);
  try {
    observer.exec(`CREATE TRIGGER interrupt_prune BEFORE DELETE ON commissioning_candidate
      WHEN OLD.ordinal=300 BEGIN SELECT RAISE(ABORT,'interrupt later pruning');END;`);
    const result = await post('/commissioning/changes', {
      change_id,
      draft_id: review.draft_id,
      draft_rev: review.draft_rev,
      preview_id: review.preview_id,
      preview_digest: review.preview_digest,
      confirmed_reconnect_channels: [],
    });
    expect(result.channels[0].state).toBe('disabled');
    expect(read()).toMatchObject({
      entries: 500,
      retired: 255,
      remaining: 245,
    });
    expect(
      observer
        .prepare(
          'SELECT high,remaining FROM commissioning_prune WHERE source_id=?',
        )
        .get(source.source_id),
    ).toMatchObject({ high: 256, remaining: 244 });
    observer.exec('DROP TRIGGER interrupt_prune');
  } finally {
    observer.close();
  }
  await gateway.restartAfterCrash();
  token = await loginAdmin(request, gateway, password);
  const resumed = read();
  expect(resumed).toMatchObject({ entries: 500, retired: 499, remaining: 1 });
  expect(Number(resumed?.charged_bytes)).toBeLessThan(2048);
  const nextSetup = await get(root);
  expect(nextSetup.sources[0]).toMatchObject({
    entries: 500,
    retired: 499,
    digest: source.digest,
  });
  const retained = await get(
    `${root}/entries?draft_rev=3&source_id=${source.source_id}`,
  );
  expect(retained.entries).toMatchObject([
    { ordinal: 1, native_id: '4660:1:11' },
  ]);
  const savedPublication = await get(`/commissioning/changes/${change_id}`);
  expect(savedPublication.channels[0].target_revision).toBe('1');
  const second = await firstDraft('B');
  expect(second.source).toMatchObject({ entries: 500, retired: 0 });
  const acceptedSignals = await get('/point/list');
  expect(acceptedSignals.map((p: { key: string }) => p.key)).toEqual([
    'field_1',
  ]);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    expect(
      db.prepare('SELECT count(*) AS n FROM commissioning_candidate').get(),
    ).toMatchObject({ n: 501 });
    expect(
      db
        .prepare(
          'SELECT count(*) AS n FROM configuration_member WHERE source_id=? AND ordinal=1',
        )
        .get(source.source_id),
    ).toMatchObject({ n: 1 });
    expect(
      db
        .prepare('SELECT count(*) AS n FROM engineering_asset WHERE digest=?')
        .get(source.asset_digest),
    ).toMatchObject({ n: 1 });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});

test('a two-channel device move binds both heads and rolls back both revisions when the second receipt fails', async ({
  gateway,
  request,
}) => {
  const { token, password } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_iec104',
  );
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const [driver] = await get('/driver/list');
  for (const index of [0, 1])
    await publishFixture(request, gateway, token, 'POST', '/channel', {
      name: `Move ${index}`,
      driver_id: driver.id,
      status: 1,
      collection_type: 0,
      report_type: 0,
      period: null,
      connection_policy: {},
      driver_config: {
        host: '127.0.0.1',
        port: 2404 + index,
        autoStartupGeneralInterrogation: false,
      },
    });
  const disabledChannels = await get('/channel/list');
  const [a, b] = disabledChannels.toSorted(
    (x: { id: number }, y: { id: number }) => x.id - y.id,
  );
  const properties = {
    device_name: 'Migrating RTU',
    device_type: 'RTU',
    driver_config: { ca: 4660 },
  };
  await publishFixture(request, gateway, token, 'POST', '/device', {
    ...properties,
    channel_id: a.id,
  });
  const members = (id: number) => `/channel/${id}/sub-devices`;
  const [device] = await get(members(a.id));
  await publishFixture(request, gateway, token, 'POST', '/point', {
    device_id: device.id,
    type: 1,
    name: 'Original',
    key: 'station_read',
    data_type: 0,
    access_mode: 0,
    transform_negate: false,
    driver_config: { ioa: 11, typeId: 1 },
  });
  const [point] = await get('/point/list');
  const raw = (method: string, path: string, data: unknown) =>
    request.fetch(`${gateway.origin}/api${path}`, {
      method,
      data,
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
    });
  const move = (expected: string) =>
    raw(
      'PUT',
      `/device?${new URLSearchParams({ expected, request_id: randomUUID() })}`,
      {
        id: device.id,
        device_name: properties.device_name,
        device_type: properties.device_type,
        channel_id: b.id,
      },
    );
  for (const [expected, code] of [
    [`${a.id}@3`, 409],
    [`${b.id}@1`, 409],
    [`${b.id}@1,${a.id}@3`, 400],
    [`${a.id}@3,${a.id}@3`, 400],
    [`${a.id}@2,${b.id}@1`, 409],
    [`${a.id}@3,${b.id}@2`, 409],
  ] as const) {
    const denied = await move(expected);
    expect(denied.status(), `${expected}: ${await denied.text()}`).toBe(code);
  }
  async function review(expected: string) {
    const response = await move(expected);
    expect(response.status(), await response.text()).toBe(200);
    const previewBody = await response.json();
    const data: CommissioningEditView = previewBody.data;
    expect(data.channels).toMatchObject([
      {
        channel_id: a.id,
        expected: '3',
        activation: 'disabled',
        devices: { removed: 1 },
        points: { removed: 1 },
      },
      {
        channel_id: b.id,
        activation: 'disabled',
        devices: { added: 1 },
        points: { added: 1 },
      },
    ]);
    return {
      draft_id: data.draft_id,
      draft_rev: data.draft_rev,
      preview_id: data.preview_id,
      preview_digest: data.preview_digest,
      change_id: randomUUID(),
      confirmed_reconnect_channels: [],
    };
  }
  const path = '/commissioning/changes';
  const obsolete = await review(`${a.id}@3,${b.id}@1`);
  await publishFixture(request, gateway, token, 'POST', '/device', {
    ...properties,
    device_name: 'Resident',
    channel_id: b.id,
    driver_config: { ca: 8888 },
  });
  const obsoleteReply = await raw('POST', path, obsolete);
  expect(obsoleteReply.status()).toBe(409);
  const commit = await review(`${a.id}@3,${b.id}@2`);
  const db = new DatabaseSync(resolve(gateway.directory, 'data/ng-gateway.db'));
  try {
    db.exec(`CREATE TRIGGER interrupt_peer BEFORE INSERT ON configuration_change_channel
      WHEN NEW.channel_id=${Number(b.id)}
      BEGIN SELECT RAISE(ABORT,'reject second channel receipt'); END;`);
    const failed = await raw('POST', path, commit);
    expect(failed.status(), await failed.text()).toBe(500);
    expect(
      db
        .prepare(
          'SELECT channel_id,desired_revision FROM channel_configuration ORDER BY channel_id',
        )
        .all(),
    ).toEqual([
      { channel_id: a.id, desired_revision: 3 },
      { channel_id: b.id, desired_revision: 2 },
    ]);
    expect(
      db
        .prepare(
          'SELECT count(*) AS n FROM configuration_change WHERE change_id=?',
        )
        .get(commit.change_id),
    ).toEqual({ n: 0 });
    const installedDevices = await get(members(a.id));
    expect(installedDevices[0].id).toBe(device.id);
    db.exec('DROP TRIGGER interrupt_peer');
  } finally {
    db.close();
  }
  const approved = await api(request, gateway, token, 'POST', path, commit);
  expect(approved.channels).toMatchObject([
    { channel_id: a.id, target_revision: '4' },
    { channel_id: b.id, target_revision: '3' },
  ]);
  await gateway.restart();
  const current = await loginAdmin(request, gateway, password);
  expect(await api(request, gateway, current, 'GET', members(a.id))).toEqual(
    [],
  );
  const target = await api(request, gateway, current, 'GET', members(b.id));
  expect(target).toHaveLength(2);
  expect(target).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: device.id, driver_config: { ca: 4660 } }),
    ]),
  );
  expect(
    await api(request, gateway, current, 'GET', '/point/list'),
  ).toMatchObject([
    { id: point.id, key: 'station_read', device_id: device.id },
  ]);
  const savedMove = await api(request, gateway, current, 'POST', path, commit);
  expect(savedMove.channels).toEqual(approved.channels);
});

test('installed source history keeps capacity exact through real HTTP staging and explicit retirement', async ({
  gateway,
  request,
}) => {
  test.setTimeout(180_000);
  const { token: credential, password } = await initializeAdmin(
    request,
    gateway,
  );
  await installNativeArtifact(
    request,
    gateway,
    credential,
    'driver',
    'ng_driver_iec104',
  );
  let token = credential;
  const post = (uri: string, data: unknown) =>
    api(request, gateway, token, 'POST', uri, data);
  const get = (uri: string) => api(request, gateway, token, 'GET', uri);
  const remove = (uri: string) => api(request, gateway, token, 'DELETE', uri);
  const [driver] = await get('/driver/list');
  const channel = {
    name: 'Idle capacity probe',
    driver_id: driver.id,
    status: 1,
    period: null,
    collection_type: 0,
    report_type: 0,
    connection_policy: {},
    driver_config: {
      host: '127.0.0.1',
      port: 2404,
      autoStartupGeneralInterrogation: false,
    },
  };
  const root = '/commissioning/drafts';
  let previous = 0;
  // This private fixture seeds only inert historical source records. The live
  // quota owner, cleanup, form proposal and rollback always use public HTTP.
  for (const count of [1, 1000, 10_000, 50_000]) {
    await seedPublishedSources(gateway, previous, count);
    previous = count;
    token = await loginAdmin(request, gateway, password);
    const storage = async () => {
      const options = await get('/commissioning/options');
      return options.capacity;
    };
    const expected = await storage();
    expect(expected.source_bytes.used).toBe(String(count * 770));
    const unfinishedList = await get(`${root}?scope=editable`);
    expect(unfinishedList.items).toEqual([]);
    const measurements: { open: number[]; propose: number[] } = {
      open: [],
      propose: [],
    };
    for (let round = 0; round < 23; round++) {
      const activities = ['open', 'propose'] as const;
      for (const activity of round % 2 === 0
        ? activities
        : activities.toReversed()) {
        const request_id = randomUUID();
        const then = performance.now();
        if (activity === 'open') {
          const draft = await post(root, {
            request_id,
            devices: [],
            protocol: 'iec104',
          });
          if (round >= 3) measurements.open.push(performance.now() - then);
          await remove(`${root}/${draft.draft_id}?expected_draft_rev=1`);
        } else {
          const preview = await post(
            `/channel?expected=new&request_id=${request_id}`,
            channel,
          );
          if (round >= 3) measurements.propose.push(performance.now() - then);
          expect(preview.channels).toMatchObject([
            { activation: 'disabled', expected: null },
          ]);
          await remove(
            `/commissioning/edits/${preview.draft_id}/previews/${
              preview.preview_id
            }?request_id=${request_id}`,
          );
        }
      }
    }
    const report = (rows: number[]) => {
      expect(rows).toHaveLength(20);
      const ordered = rows.toSorted((a, b) => a - b);
      return { p50: ordered[9], p95: ordered[18] };
    };
    console.log(
      `commissioning-history-ms ${JSON.stringify({
        count,
        open: report(measurements.open),
        proposal: report(measurements.propose),
      })}`,
    );
    const currentStorage = await storage();
    expect(currentStorage.source_bytes).toEqual(expected.source_bytes);
    expect(await get('/channel/list')).toEqual([]);
  }
});
