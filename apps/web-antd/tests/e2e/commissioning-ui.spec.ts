import type { Page } from '@playwright/test';

import type { CommissioningEditView } from '../../src/api/generated/commissioning-edit-view';

import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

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

test('IEC104 operator imports an engineering list first, binds a device and publishes only reviewed offline changes', async ({
  gateway,
  page,
  request,
}, testInfo) => {
  const { token, password } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_iec104',
  );
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const failures: string[] = [];
  const calls: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (
      path.startsWith('/api/commissioning') ||
      path.startsWith('/api/control')
    )
      calls.push(`${request.method()} ${path}`);
  });
  const item = (id: string) => page.getByTestId(id);
  await page.setViewportSize({ width: 1540, height: 960 });
  await enterWorkspace(page, gateway, password);
  await item('protocol-iec104').click();
  await expect(item('protocol-iec104')).toHaveAttribute('aria-pressed', 'true');
  await item('protocol-opcua').hover();
  await expect(
    item('protocol-iec104').getByTestId('active-protocol'),
  ).toBeVisible();
  await expect(item('active-protocol')).toHaveCount(1);
  await page.screenshot({
    path: testInfo.outputPath('landing.png'),
    animations: 'disabled',
  });
  await item('create-draft').click();
  await expect(item('channel-name')).toBeVisible();
  await item('step-sources').click();
  await expect(item('connect')).toHaveCount(0);
  await expect(item('observe')).toHaveCount(0);
  await item('point-table').setInputFiles({
    name: '站端清册.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        protocol: 'iec104',
        points: [1, 2, 3].map((ioa) => ({
          name: `断路器 ${ioa}`,
          key: `breaker_${ioa}`,
          device: '4660',
          driver_config: { ioa, typeId: 1 },
          data_type: 0,
        })),
      }),
    ),
  });
  await item('parse').click();
  await expect(item('candidate-table')).toContainText('断路器 3');
  await expect(item('binding')).toContainText('4660:1:1');
  await expect(item('new-device-from-entry')).toBeVisible();
  await expect(item('choose-all')).toBeDisabled();
  await expect(item('review-change')).toBeEnabled();
  await item('step-connection').click();
  await addDevice(page, '站内测控', 'RTU', 4660);
  await item('channel-name').fill('主变站');
  await page.getByLabel('主机地址', { exact: true }).fill('127.0.0.1');
  await item('save-connection').click();
  await expect(item('point-table')).toBeAttached();
  await expect(item('connect')).toHaveCount(0);
  await item('step-selection').click();
  await expect(item('entry-2')).toContainText('断路器 2');
  await item('inventory-start').click();
  await expect(item('inventory')).toContainText('已核对 3 项');
  await item('partition-new').click();
  await expect(item('entry-2')).toContainText('未绑定的原生地址');
  await expect(item('new-device-from-entry')).toHaveCount(0);
  await item('choose-all').click();
  await expect(item('batch-not-saved')).toContainText('0');
  await expect(item('review-change')).toBeDisabled();
  await expect(item('step-review')).toBeDisabled();
  await expect(item('candidate-search')).toBeDisabled();
  await item('reset-batch').click();
  await expect(item('review-change')).toBeEnabled();
  await expect(item('batch-not-saved')).toHaveCount(0);
  await item('choose-all').click();
  await item('candidate-table')
    .getByRole('checkbox', { name: '断路器 2' })
    .click();
  await expect(
    item('candidate-table').getByRole('checkbox', { name: '断路器 1' }),
  ).toBeChecked();
  await expect(
    item('candidate-table').getByRole('checkbox', { name: '断路器 2' }),
  ).not.toBeChecked();
  await expect(item('batch-count')).toContainText('排除 1 项');
  await page.screenshot({
    path: testInfo.outputPath('selection.png'),
    animations: 'disabled',
  });
  await item('assign').click();
  await confirmPopover(page);
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible();
  await item('review-change').click();
  await expect(item('count-newPoints')).toHaveText('2');
  await expect(item('count-newDevices')).toHaveText('1');
  await expect(item('first-configuration')).toBeVisible();
  await expect(item('count-deletions')).toHaveText('0');
  await expect(item('review')).toContainText('有 2 个读点尚未观察到现场样本');
  await expect(item('comparison-list').locator('button')).toHaveCount(2);
  await item('comparison-list').locator('button').last().click();
  await expect(item('comparison-fields')).toContainText('4660:3:1');
  await expect(item('native-address-row').locator('td')).toHaveText([
    '4660:3:1',
    '4660:3:1',
  ]);
  await expect(item('comparison-list')).toContainText('启用后核验');
  await item('comparison-scope').click();
  await expect(item('comparison-fields')).toContainText('主变站');
  await item('comparison-added').click();
  await expect(item('comparison-fields')).toContainText('4660:1:1');
  expect(await get('/channel/list')).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('review.png') });
  await item('publish-change').click();
  await expect(item('activation-state')).toHaveText('未启用');
  await expect(item('verification')).toHaveCount(0);
  const points = await get('/point/list');
  expect(points.map((point: { key: string }) => point.key).toSorted()).toEqual([
    'breaker_1',
    'breaker_3',
  ]);
  expect(
    points.every((point: { access_mode: number }) => point.access_mode === 0),
  ).toBe(true);
  await page.reload();
  await expect(item('activation-state')).toHaveText('未启用');
  expect(
    calls.filter((call) => call === 'POST /api/commissioning/changes'),
  ).toHaveLength(1);

  // A second editor changes the installed label. Reconcile the two sources in the operator UI.
  const point = points.find(
    (entry: { key: string }) => entry.key === 'breaker_3',
  );
  const post = (path: string, data: unknown) =>
    api(request, gateway, token, 'POST', path, data);
  const [channel] = await get('/channel/list');
  const existing = await post('/commissioning/drafts', {
    request_id: randomUUID(),
    channel_id: channel.id,
    device_id: point.device_id,
    protocol: 'iec104',
    devices: [
      {
        local_ref: 'existing',
        device_id: point.device_id,
        name: '站内测控',
        device_type: 'RTU',
        driver_config: { ca: 4660 },
      },
    ],
  });
  const root = `/commissioning/drafts/${existing.draft_id}`;
  await post(`${root}/sources`, {
    expected_draft_rev: '1',
    label: '二次变更',
    project: JSON.stringify({
      protocol: 'iec104',
      points: [1, 3].map((ioa) => ({
        device: '4660',
        name: `清册记录 ${ioa}`,
        key: `breaker_${ioa}`,
        data_type: 0,
        driver_config: { ioa, typeId: 1 },
      })),
    }),
  });
  const sourceDraft = await get(root);
  const source_id = sourceDraft.sources[0].source_id;
  await post(`${root}/selections`, {
    expected_draft_rev: '2',
    source_id,
    ordinals: [2],
    intent: 'add',
    choice: { device_ref: 'existing', name: '线路三号开关' },
  });
  await page.goto(
    `${gateway.origin}/#/southward/commissioning?draft=${existing.draft_id}`,
  );
  await expect(item('candidate-table')).toContainText('清册记录 3');
  await item('inventory-start').click();
  await expect(item('inventory')).toContainText('已核对 2 项');
  await item('partition-site').click();
  await expect(item('entry-2')).toContainText('现场差异');
  await publishFixture(request, gateway, token, 'PUT', '/point', {
    id: point.id,
    device_id: point.device_id,
    key: point.key,
    type: point.type,
    data_type: 0,
    access_mode: 0,
    name: '运行人员修订',
    transform_negate: false,
    driver_config: { ioa: 3, typeId: 1 },
  });
  await item('review-change').click();
  await expect(item('count-issues')).toHaveText('1');
  await expect(item('publish-change')).toBeDisabled();
  await expect(item('comparison-fields')).toContainText('断路器 3');
  await expect(item('comparison-fields')).toContainText('运行人员修订');
  await expect(item('native-address-row').locator('td')).toHaveText(
    Array.from({ length: 5 }, () => '4660:3:1'),
  );
  await expect(item('comparison-fields')).toContainText('线路三号开关');
  await expect(item('resolve-fields')).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('choice.png') });
  await item('resolve-name-proposed').check();
  await item('resolve-fields').click();
  await expect(item('count-issues')).toHaveText('0');
  await expect(item('count-changes')).toHaveText('1');
  await expect(item('comparison-fields')).toContainText('线路三号开关');
  await expect(item('publish-change')).toBeEnabled();
  const signalsBeforeRename = await get('/point/list');
  expect(
    signalsBeforeRename.find((value: { id: number }) => value.id === point.id)
      .name,
  ).toBe('运行人员修订');
  await item('publish-change').click();
  await expect(item('activation-state')).toHaveText('未启用');
  const renamedSignals = await get('/point/list');
  expect(
    renamedSignals.find((value: { id: number }) => value.id === point.id).name,
  ).toBe('线路三号开关');
  expect(
    calls.filter((call) => call === 'POST /api/commissioning/changes'),
  ).toHaveLength(2);

  await page.goto(
    `${gateway.origin}/#/southward/commissioning?channel_id=${channel.id}`,
  );
  await item('show-versions').click();
  await expect(item('version-table')).toBeVisible();
  await expect(item('restore-3')).toHaveCount(0);
  await item('restore-1').click();
  await expect(item('restore-intent')).toBeVisible();
  await expect(item('count-changes')).toHaveText('1');
  await expect(item('comparison-fields')).toContainText('线路三号开关');
  await expect(item('comparison-fields')).toContainText('断路器 3');
  const updatedSignals = await get('/point/list');
  expect(
    updatedSignals.find((value: { id: number }) => value.id === point.id).name,
  ).toBe('线路三号开关');
  await page.screenshot({ path: testInfo.outputPath('restore.png') });
  await item('publish-change').click();
  await expect(item('activation-state')).toHaveText('未启用');
  const clearedSignals = await get('/point/list');
  expect(
    clearedSignals.find((value: { id: number }) => value.id === point.id).name,
  ).toBe('断路器 3');
  expect(
    calls.filter((call) => call === 'POST /api/commissioning/changes'),
  ).toHaveLength(3);

  expect(
    calls.filter(
      (call) =>
        call.endsWith('/tasks') || call === 'POST /api/control/operations',
    ),
  ).toEqual([]);
  await expect(page.locator('body')).not.toContainText('page.commissioning.');
  expect(failures).toEqual([]);
});

async function spreadsheet(
  challenge:
    | 'formula'
    | 'invalid-last'
    | 'large'
    | 'method'
    | 'station'
    | `edit-${'action' | 'device' | 'device-points' | 'inconsistent' | 'point'}`
    | `group-${number}`,
) {
  const peer = process.env.NG_GATEWAY_VERIFICATION_PEER;
  if (
    !peer ||
    !peer.startsWith('/') ||
    (await realpath(peer)) !== peer ||
    createHash('sha256')
      .update(await readFile(peer))
      .digest('hex') !== process.env.NG_GATEWAY_VERIFICATION_PEER_SHA256
  )
    throw new Error('Verification peer mismatch');
  return execFileSync(peer, ['commissioning-sheet', challenge], {
    maxBuffer: 16 * 1024 * 1024,
    timeout: 60_000,
    env: { TMPDIR: process.env.TMPDIR },
  });
}
const mimeType =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

test('IEC104 workbook preserves the exact original and rejects cached formulas and an invalid final address before staging', async ({
  gateway,
  request,
  page,
}) => {
  const { token, password } = await initializeAdmin(request, gateway);
  await enterWorkspace(page, gateway, password);
  await page.getByTestId('protocol-iec104').click();
  await page.getByTestId('create-draft').click();
  await page.getByTestId('step-sources').click();
  const root = `/commissioning/drafts/${new URLSearchParams(
    new URL(page.url()).hash.split('?')[1],
  ).get('draft')}`;
  const template = page.waitForEvent('download');
  await page.getByTestId('template').click();
  const downloadedTemplate = await template;
  expect(downloadedTemplate.suggestedFilename()).toBe(
    'iec104-commissioning.xlsx',
  );
  for (const key of ['formula', 'invalid-last', 'station'] as const) {
    const bytes = await spreadsheet(key);
    const sheet = { mimeType, name: '同名站表.xlsx', buffer: bytes };
    await page.getByTestId('point-table').setInputFiles(sheet);
    const reply = page.waitForResponse(
      (r) => r.url().includes('/workbook?') && r.request().method() === 'POST',
    );
    await page.getByTestId('parse').click();
    const response = await reply;
    const value = await response.text();
    if (key !== 'station') {
      expect(response.status(), value).toBe(key === 'formula' ? 400 : 422);
      expect(value).toMatch(
        key === 'formula' ? /literal|formula/i : /worksheet row 4/,
      );
      expect(await api(request, gateway, token, 'GET', root)).toMatchObject({
        draft_rev: '1',
        sources: [],
        selected: 0,
      });
      continue;
    }
    expect(response.status(), value).toBe(200);
    await expect(page.getByTestId('entry-3')).toContainText('Breaker 3');
    const current = await api(request, gateway, token, 'GET', root);
    const digest = createHash('sha256').update(bytes).digest('hex');
    expect(current).toMatchObject({
      draft_rev: '2',
      sources: [
        {
          label: '同名站表.xlsx',
          kind: 'workbook',
          asset_digest: digest,
          digest,
          entries: 3,
        },
      ],
    });
    const download = page.waitForEvent('download');
    await page.getByTestId('download-source').click();
    const original = await download;
    expect(original.suggestedFilename()).toBe(`${digest}.xlsx`);
    const path = await original.path();
    if (!path) throw new Error('Missing downloaded workbook');
    expect(await readFile(path)).toEqual(bytes);
  }
  expect(await api(request, gateway, token, 'GET', '/channel/list')).toEqual(
    [],
  );
});

test('commissioning workbook enforces expansion limits and imports ten distinct groups totaling one hundred thousand literal rows', async ({
  gateway,
  request,
  page,
}) => {
  test.setTimeout(150_000);
  const { token, password } = await initializeAdmin(request, gateway);
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const options = await get('/commissioning/options');
  expect(options.workbook).toMatchObject({
    entry_bytes: '8388608',
    expanded_bytes: '16777216',
    file_bytes: '4194304',
    cells: '131072',
  });
  await enterWorkspace(page, gateway, password);
  await page.getByTestId('protocol-iec104').click();
  await page.getByTestId('create-draft').click();
  await page.getByTestId('step-sources').click();
  const path = `/commissioning/drafts/${new URLSearchParams(
    new URL(page.url()).hash.split('?')[1],
  ).get('draft')}`;
  const input = page.getByTestId('point-table');
  const large = await spreadsheet('large');
  expect(large.length).toBeLessThan(4_194_304);
  await input.setInputFiles({
    name: 'entire-site.xlsx',
    mimeType,
    buffer: large,
  });
  await page.getByTestId('parse').click();
  await expect(page.getByTestId('workbook-problem')).toContainText(
    'workbook entry bytes',
  );
  expect(await get(path)).toMatchObject({ sources: [], draft_rev: '1' });
  const chunks = [];
  for (let index = 0; index < 10; index++)
    chunks.push({
      name: `station-${index}.xlsx`,
      mimeType,
      buffer: await spreadsheet(`group-${index}`),
    });
  await input.setInputFiles(chunks);
  await page.getByTestId('parse').click();
  await expect(page.getByTestId('entry-1')).toContainText('Breaker 90001', {
    timeout: 90_000,
  });
  const detail = await get(path);
  expect(detail.draft_rev).toBe('11');
  expect(detail.sources).toHaveLength(10);
  for (const [i, source] of detail.sources.entries()) {
    const original = chunks[i];
    if (!original) throw new Error('Missing independently generated group');
    expect(source).toMatchObject({
      entries: 10_000,
      label: original.name,
      digest: createHash('sha256').update(original.buffer).digest('hex'),
    });
    const address = (i + 1) * 10_000;
    const data = await get(
      `${path}/entries?draft_rev=11&source_id=${
        source.source_id
      }&search=Breaker%20${address}`,
    );
    expect(data.entries).toMatchObject([
      {
        ordinal: 10_000,
        native_id: `4660:${address}:1`,
        key: `breaker_${address}`,
        readable: true,
        writable: false,
        sample: null,
      },
    ]);
  }
  expect(await get('/channel/list')).toEqual([]);
  expect(await get('/driver/list')).toEqual([]);
});

test('commissioning workbook binds an explicitly declared zero-input Method and rejects a different scope before publication', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  const headers = {
    'X-Gateway-Contract': 'boot',
    Authorization: `Bearer ${token}`,
    Origin: gateway.origin,
  };
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const post = (path: string, data: unknown) =>
    api(request, gateway, token, 'POST', path, data);
  const draft = await post('/commissioning/drafts', {
    protocol: 'opcua',
    request_id: randomUUID(),
  });
  const path = `/commissioning/drafts/${draft.draft_id}`;
  const upload = (buffer: Buffer) =>
    request.post(
      `${gateway.origin}/api${
        path
      }/workbook?expected_draft_rev=1&label=verified-site-reference`,
      {
        headers,
        timeout: 60_000,
        multipart: { file: { buffer, mimeType, name: 'input.xlsx' } },
      },
    );
  const refused = await upload(await spreadsheet('station'));
  expect(refused.status(), await refused.text()).toBe(400);
  const bytes = await spreadsheet('method');
  const response = await upload(bytes);
  expect(response.status(), await response.text()).toBe(200);
  const stagedDraft = await get(path);
  const source = stagedDraft.sources[0];
  expect(source.digest).toBe(createHash('sha256').update(bytes).digest('hex'));
  expect(source.entries).toBe(1);
  const data = await get(
    `${path}/entries?draft_rev=2&source_id=${source.source_id}`,
  );
  expect(data.entries).toMatchObject([
    {
      key: 'reset',
      purpose: 'action',
      readable: false,
      writable: true,
      sample: null,
      configuration: {
        kind: 'opcua_method',
        signature: {
          object_id: 'nsu=urn:ng:a4:physical-device;s=PumpA',
          method_id: 'nsu=urn:ng:a4:physical-device;s=PumpA.Reset',
          inputs: [],
          outputs: [],
          types: [],
          defaults: [],
        },
        output_limit: 2048,
      },
    },
  ]);
  const replaced = await upload(await spreadsheet('station'));
  expect(replaced.status(), await replaced.text()).toBe(409);
  const recoveredDraft = await get(path);
  expect(recoveredDraft.sources).toEqual([source]);
  expect(await get('/driver/list')).toEqual([]);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_opcua',
  );
  const [driver] = await get('/driver/list');
  await api(request, gateway, token, 'PATCH', path, {
    expected_draft_rev: '2',
    channel: {
      name: 'Offline methods',
      driver_id: driver.id,
      status: 1,
      collection_type: 1,
      period: 1000,
      report_type: 0,
      connection_policy: {},
      driver_config: {
        url: 'opc.tcp://127.0.0.1:4840/',
        applicationName: 'Laboratory',
        applicationUri: 'urn:ng:local:workbook',
        serverUri: 'urn:example:bench',
        auth: { kind: 'anonymous' },
        securityPolicy: 0,
        securityMode: 1,
      },
    },
    devices: [
      {
        local_ref: 'press',
        name: 'Press',
        device_type: 'simulated',
        driver_config: {},
      },
    ],
  });
  const assign = (revision: string, effect: unknown) =>
    post(`${path}/selections`, {
      expected_draft_rev: revision,
      source_id: source.source_id,
      ordinals: [1],
      intent: 'add',
      choice: {
        device_ref: 'press',
        access_mode: 1,
        write_binding: { effect, output_limit: 2048 },
      },
    });
  await assign('3', { kind: 'authority' });
  expect(
    await post(`${path}/preview`, { expected_draft_rev: '4' }),
  ).toMatchObject({
    can_publish: false,
    conflicts: [{ reason: 'declared_method_binding_changed' }],
  });
  await assign('4', {
    kind: 'nodes',
    nodes: ['nsu=urn:ng:a4:physical-device;s=Second'],
  });
  const review = await post(`${path}/preview`, { expected_draft_rev: '5' });
  expect(review).toMatchObject({
    new_actions: 1,
    new_points: 0,
    control_targets: 1,
    activation: 'disabled',
    can_publish: true,
  });
  const change = await post('/commissioning/changes', {
    change_id: randomUUID(),
    draft_id: draft.draft_id,
    draft_rev: '5',
    preview_id: review.preview_id,
    preview_digest: review.preview_digest,
    confirmed_reconnect_channels: [],
  });
  const [device] = await get(
    `/channel/${change.channels[0].channel_id}/sub-devices`,
  );
  const [action] = await get(`/action/by-device/${device.id}`);
  expect(action).toMatchObject({
    command: 'reset',
    inputs: [],
    target: data.entries[0].configuration,
  });
});
test('two browser editors keep the original head and a stale rename cannot erase an applied scale', async ({
  request,
  page,
  gateway,
}, testInfo) => {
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
  await publishFixture(request, gateway, token, 'POST', '/channel', {
    name: 'Revision owner',
    driver_id: driver.id,
    status: 1,
    collection_type: 0,
    period: null,
    report_type: 0,
    connection_policy: {},
    driver_config: {
      host: '127.0.0.1',
      port: 2404,
      autoStartupGeneralInterrogation: false,
    },
  });
  const [channel] = await get('/channel/list');
  await publishFixture(request, gateway, token, 'POST', '/device', {
    device_name: 'Station A',
    device_type: 'RTU',
    channel_id: channel.id,
    driver_config: { ca: 4660 },
  });
  const [device] = await get(`/channel/${channel.id}/sub-devices`);
  await publishFixture(request, gateway, token, 'POST', '/point', {
    device_id: device.id,
    name: 'Guide pressure',
    key: 'pressure',
    type: 1,
    data_type: 3,
    access_mode: 0,
    unit: 'kPa',
    transform_negate: false,
    driver_config: { ioa: 600, typeId: 11 },
  });
  const [point] = await get('/point/list');
  expect(point.transform_scale).toBeNull();
  const errors: string[] = [];
  const requests: string[] = [];
  async function editor(tab: Page) {
    tab.on('pageerror', (cause) => errors.push(cause.message));
    tab.on('request', (call) => {
      const url = new URL(call.url());
      if (url.pathname === '/api/point' && call.method() === 'PUT') {
        requests.push(url.searchParams.get('expected') ?? '');
      }
      if (
        url.pathname === '/api/commissioning/changes' &&
        call.method() === 'POST'
      )
        requests.push('publish');
    });
    await tab.setViewportSize({ width: 1560, height: 1050 });
    await tab.goto(`${gateway.origin}/#/southward/channel`);
    await tab
      .locator('tr')
      .filter({ hasText: 'Revision owner' })
      .locator('button[code="subDevice"]')
      .click();
    await tab
      .locator('tr')
      .filter({ hasText: 'Station A' })
      .locator('button[code="pointManagement"]')
      .click();
    await tab
      .locator('tr')
      .filter({ hasText: 'Guide pressure' })
      .locator('button[code="edit"]')
      .click();
    const drawer = tab
      .getByRole('dialog')
      .filter({ hasText: '缩放倍率' })
      .last();
    await expect(
      drawer.getByRole('textbox', { name: /^\*?\s*名称$/ }),
    ).toHaveValue('Guide pressure');
    return drawer;
  }
  await enterWorkspace(page, gateway, password);
  const second = await page.context().newPage();
  try {
    const a = await editor(page);
    const b = await editor(second);
    await a.getByRole('spinbutton', { name: /缩放倍率/ }).fill('0.25');
    await a
      .getByRole('button', { name: /确\s*定|确\s*认/ })
      .last()
      .click();
    await expect(page.getByTestId('edit-review')).toContainText('0.25');
    await expect(page.getByTestId('edit-publish')).toBeEnabled();
    await page.screenshot({
      path: testInfo.outputPath('scale-preview.png'),
      animations: 'disabled',
    });
    const initialSignals = await get('/point/list');
    expect(initialSignals[0].transform_scale).toBeNull();
    await page.getByTestId('edit-publish').click();
    await expect(page.getByTestId('edit-change-id')).toBeVisible();
    await expect(page.getByTestId('edit-review')).toContainText(
      '已应用停用配置',
    );
    await b.getByRole('textbox', { name: /^\*?\s*名称$/ }).fill('Other editor');
    await b
      .getByRole('button', { name: /确\s*定|确\s*认/ })
      .last()
      .click();
    await expect(second.getByTestId('edit-problem')).toContainText(
      '配置或操作状态已变化',
    );
    await expect(second.getByTestId('edit-publish')).toHaveCount(0);
    expect(await get('/point/list')).toMatchObject([
      {
        id: point.id,
        name: 'Guide pressure',
        transform_scale: 0.25,
        unit: 'kPa',
      },
    ]);
    expect(requests).toEqual([`${channel.id}@3`, 'publish', `${channel.id}@3`]);
    expect(errors).toEqual([]);
  } finally {
    await second.close();
  }
});
test('editable drafts resume beyond the recent 32 with a stable session cursor while inserts race', async ({
  gateway,
  request,
  page,
}) => {
  const { token, password } = await initializeAdmin(request, gateway);
  const root = '/commissioning/drafts';
  const items: string[] = [];
  const create = async (n: number) => {
    const row = await api(request, gateway, token, 'POST', root, {
      request_id: randomUUID(),
      protocol: 'iec104',
      devices: [
        {
          local_ref: 's',
          name: `Draft ${n}`,
          device_type: 'rtu',
          driver_config: { ca: 4660 },
        },
      ],
    });
    items.push(row.draft_id);
  };
  for (let n = 0; n < 33; n++) await create(n);
  const recent = await api(
    request,
    gateway,
    token,
    'GET',
    `${root}?scope=recent`,
  );
  expect(recent.items).toHaveLength(32);
  expect(recent.cursor).toBeNull();
  const first = await api(
    request,
    gateway,
    token,
    'GET',
    `${root}?scope=editable`,
  );
  const ids = (row: { items: { draft_id: string }[] }) =>
    row.items.map((i) => i.draft_id);
  expect(ids(first)).toEqual(items.slice(1).toReversed());
  expect(first.cursor).toBeTruthy();
  await create(33);
  const next = `${root}?scope=editable&cursor=${first.cursor}`;
  const tail = await api(request, gateway, token, 'GET', next);
  expect(ids(tail)).toEqual([items[0]]);
  expect(tail.cursor).toBeNull();
  const foreign = await loginAdmin(request, gateway, password);
  const raw = (path: string, credential: string) =>
    request.get(`${gateway.origin}/api${path}`, {
      headers: {
        Authorization: `Bearer ${credential}`,
        'X-Gateway-Contract': 'boot',
      },
    });
  const foreignCursor = await raw(next, foreign);
  expect(foreignCursor.status()).toBe(409);
  const recentCursor = await raw(
    `${root}?scope=recent&cursor=${first.cursor}`,
    token,
  );
  expect(recentCursor.status()).toBe(409);
  await enterWorkspace(page, gateway, password);
  await page.getByTestId('all-drafts').click();
  await expect(page.getByTestId(`draft-${items[33]}`)).toBeVisible();
  await page.getByTestId('next-drafts').click();
  await expect(page.getByTestId(`draft-${items[0]}`)).toContainText('Draft 0');
  await page.getByTestId('previous-drafts').click();
  await page.getByTestId('next-drafts').click();
  await page.getByTestId(`draft-${items[0]}`).click();
  await expect(page).toHaveURL(new RegExp(`draft=${items[0]}`));
  await api(
    request,
    gateway,
    token,
    'DELETE',
    `${root}/${items[0]}?expected_draft_rev=1`,
  );
  expect(ids(await api(request, gateway, token, 'GET', next))).toEqual([]);
  await gateway.restart();
  const after = await loginAdmin(request, gateway, password);
  const expiredCursor = await raw(next, after);
  expect(expiredCursor.status()).toBe(409);
  const resume = await api(
    request,
    gateway,
    after,
    'GET',
    `${root}?scope=editable`,
  );
  const last = await api(
    request,
    gateway,
    after,
    'GET',
    `${root}?scope=editable&cursor=${resume.cursor}`,
  );
  expect(ids(last)).toEqual([items[1]]);
});
test('an interrupted quick edit survives a reload and an explicit retry reuses the exact original confirmation', async ({
  gateway,
  request,
  page,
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
  await publishFixture(request, gateway, token, 'POST', '/channel', {
    name: 'Receipt recovery',
    driver_id: driver.id,
    status: 1,
    collection_type: 0,
    period: null,
    report_type: 0,
    connection_policy: {},
    driver_config: {
      host: '127.0.0.1',
      port: 2404,
      autoStartupGeneralInterrogation: false,
    },
  });
  const [channel] = await get('/channel/list');
  await publishFixture(request, gateway, token, 'POST', '/device', {
    device_name: 'Probe A',
    device_type: 'RTU',
    channel_id: channel.id,
    driver_config: { ca: 4660 },
  });
  const [device] = await get(`/channel/${channel.id}/sub-devices`);
  await publishFixture(request, gateway, token, 'POST', '/point', {
    device_id: device.id,
    name: 'Recovery signal',
    key: 'recovery',
    type: 1,
    data_type: 3,
    access_mode: 0,
    unit: 'kPa',
    transform_negate: false,
    driver_config: { ioa: 600, typeId: 11 },
  });
  const changes = '/api/commissioning/changes';
  const confirmations: string[] = [];
  const lookups: string[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path === changes && req.method() === 'POST')
      confirmations.push(req.postData() ?? '');
    if (path.startsWith(`${changes}/`) && req.method() === 'GET')
      lookups.push(path);
  });
  await enterWorkspace(page, gateway, password);
  await page.setViewportSize({ width: 1560, height: 1050 });
  await page.goto(`${gateway.origin}/#/southward/channel`);
  const row = (name: string) => page.locator('tr').filter({ hasText: name });
  await row('Receipt recovery').locator('button[code="subDevice"]').click();
  await row('Probe A').locator('button[code="pointManagement"]').click();
  await row('Recovery signal').locator('button[code="edit"]').click();
  const drawer = page
    .getByRole('dialog')
    .filter({ hasText: '缩放倍率' })
    .last();
  await drawer.getByRole('spinbutton', { name: /缩放倍率/ }).fill('0.125');
  await drawer
    .getByRole('button', { name: /确\s*定|确\s*认/ })
    .last()
    .click();
  await expect(page.getByTestId('edit-publish')).toBeEnabled();
  const db = new DatabaseSync(resolve(gateway.directory, 'data/ng-gateway.db'));
  try {
    db.exec(
      "CREATE TRIGGER refuse_installation BEFORE INSERT ON configuration_change BEGIN SELECT RAISE(ABORT,'interrupted');END;",
    );
    const first = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === changes &&
        res.request().method() === 'POST',
    );
    await page.getByTestId('edit-publish').click();
    const refusedInstall = await first;
    expect(refusedInstall.status()).toBe(500);
    await expect(page.getByTestId('lookup-edit')).toBeVisible();
    expect(confirmations).toHaveLength(1);
    const [firstConfirmation] = confirmations;
    if (!firstConfirmation) throw new Error('Missing original request');
    const prior = JSON.parse(firstConfirmation);
    const record = await page.evaluate(() =>
      Object.entries(sessionStorage).filter(([key]) =>
        key.startsWith('ng-management-confirmation:'),
      ),
    );
    expect(record).toHaveLength(1);
    const [cached] = record;
    if (!cached) throw new Error('Missing pending confirmation');
    const saved = JSON.parse(cached[1]);
    expect(Object.keys(saved).toSorted()).toEqual([
      'expires',
      'request',
      'targets',
    ]);
    expect(saved.targets).toEqual([{ channel: channel.id, revision: '4' }]);
    expect(saved.request).toEqual(prior);
    const protectedValues = await get('/point/list');
    expect(protectedValues[0].transform_scale).toBeNull();
    db.exec('DROP TRIGGER refuse_installation');
    await page.reload();
    await expect(page.getByTestId('pending-edit')).toContainText(
      prior.change_id,
    );
    await expect(page.getByTestId('retry-edit')).toBeEnabled();
    expect(lookups).toEqual([`${changes}/${prior.change_id}`]);
    expect(confirmations).toHaveLength(1);
    await page.getByTestId('retry-edit').click();
    await confirmPopover(page);
    await expect(page.getByTestId('edit-change-id')).toHaveText(
      prior.change_id,
    );
    expect(confirmations).toEqual([confirmations[0], confirmations[0]]);
    expect(
      db
        .prepare(
          'SELECT count(*) AS n FROM configuration_change WHERE change_id=?',
        )
        .get(prior.change_id),
    ).toEqual({ n: 1 });
    expect(
      db
        .prepare(
          'SELECT desired_revision FROM channel_configuration WHERE channel_id=?',
        )
        .get(channel.id),
    ).toEqual({ desired_revision: 4 });
    const confirmedValues = await get('/point/list');
    expect(confirmedValues[0].transform_scale).toBe(0.125);
    expect(
      await page.evaluate(() =>
        Object.keys(sessionStorage).some((key) =>
          key.startsWith('ng-management-confirmation:'),
        ),
      ),
    ).toBe(false);
  } finally {
    db.close();
  }
});
test('all four management workbooks require an original revision and one atomic publication', async ({
  gateway,
  request,
  page,
}) => {
  test.setTimeout(120_000);
  const { token, password } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_modbus',
  );
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const [driver] = await get('/driver/list');
  await publishFixture(request, gateway, token, 'POST', '/channel', {
    name: 'Workbook installation',
    driver_id: driver.id,
    collection_type: 1,
    period: 1000,
    status: 1,
    report_type: 0,
    connection_policy: {},
    driver_config: {
      byteOrder: 0,
      wordOrder: 0,
      connection: { kind: 'tcp', host: '127.0.0.1', port: 1502 },
    },
  });
  const [channel] = await get('/channel/list');
  const owner = `/channel/${channel.id}`;
  const members = `${owner}/sub-devices`;
  const headers = {
    Origin: gateway.origin,
    Authorization: `Bearer ${token}`,
    'X-Gateway-Contract': 'boot',
  };
  const upload = async (
    path: string,
    kind: 'action' | 'device' | 'device-points' | 'inconsistent' | 'point',
  ) =>
    request.post(`${gateway.origin}/api${path}`, {
      headers,
      multipart: {
        file: {
          buffer: await spreadsheet(`edit-${kind}`),
          name: 'rows.xlsx',
          mimeType,
        },
      },
    });
  const review = async (
    parent: string,
    kind: 'action' | 'device' | 'point',
    revision: number,
  ) => {
    const url = `${parent}/import-${kind}`;
    const inspected = await upload(`${url}-preview`, kind);
    expect(inspected.status(), await inspected.text()).toBe(200);
    const inspectionBody = await inspected.json();
    expect(inspectionBody.data).toMatchObject({
      invalid: 0,
      totalRows: kind === 'action' ? 2 : 1,
    });
    const missing = await upload(`${url}-review`, kind);
    expect(missing.status(), await missing.text()).toBe(400);
    const staged = await upload(
      `${url}-review?request_id=${randomUUID()}&expected=${channel.id}@${
        revision
      }`,
      kind,
    );
    expect(staged.status(), await staged.text()).toBe(200);
    const stagedBody = await staged.json();
    const receipt = stagedBody.data;
    expect(receipt.channels).toMatchObject([
      {
        channel_id: channel.id,
        expected: String(revision),
        target: String(revision + 1),
        activation: 'disabled',
      },
    ]);
    expect(receipt.reconnect_channels).toEqual([]);
    return receipt;
  };
  type Stamp = {
    draft_id: string;
    draft_rev: string;
    preview_digest: string;
    preview_id: string;
  };
  const intent = (value: Stamp) => ({
    draft_id: value.draft_id,
    draft_rev: value.draft_rev,
    preview_id: value.preview_id,
    preview_digest: value.preview_digest,
    change_id: randomUUID(),
    confirmed_reconnect_channels: [],
  });
  const submit = (data: ReturnType<typeof intent>) =>
    request.post(`${gateway.origin}/api/commissioning/changes`, {
      headers,
      data,
    });
  const inconsistent = await upload(
    `${owner}/import-device-points-review?request_id=${randomUUID()}&expected=${
      channel.id
    }@1`,
    'inconsistent',
  );
  expect(inconsistent.status(), await inconsistent.text()).toBe(422);
  expect(await get(members)).toEqual([]);
  await enterWorkspace(page, gateway, password);
  await page.setViewportSize({ width: 1590, height: 1040 });
  await page.goto(`${gateway.origin}/#/southward/channel`);
  await page
    .locator('tr')
    .filter({ hasText: 'Workbook installation' })
    .locator('button[code="subDevice"]')
    .click();
  await page.getByTestId('import-device-list').click();
  const opened = page.waitForEvent('filechooser');
  await page.getByText('设备+点位', { exact: true }).last().click();
  const previewed = page.waitForResponse((response) =>
    response.url().endsWith(`${owner}/import-device-points-preview`),
  );
  const uploadPicker = await opened;
  await uploadPicker.setFiles({
    name: 'device-signals.xlsx',
    mimeType,
    buffer: await spreadsheet('edit-device-points'),
  });
  const rows = await previewed;
  expect(rows.status(), await rows.text()).toBe(200);
  const selectedRows = await rows.json();
  expect(selectedRows.data).toMatchObject({
    valid: 3,
    totalRows: 3,
    invalid: 0,
  });
  const impact = page.waitForResponse((response) =>
    response.url().includes(`${owner}/import-device-points-review?`),
  );
  await page.getByRole('button', { name: '继续核对影响' }).click();
  const proposed = await impact;
  expect(proposed.status(), await proposed.text()).toBe(200);
  expect(new URL(proposed.url()).searchParams.get('expected')).toBe(
    `${channel.id}@1`,
  );
  const reviewBody = await proposed.json();
  expect(reviewBody.data.channels).toMatchObject([
    { devices: { added: 1 }, points: { added: 3 } },
  ]);
  await expect(page.getByTestId('edit-review')).toContainText(
    'device-signals.xlsx',
  );
  expect(await get(members)).toEqual([]);
  await page.getByTestId('edit-publish').click();
  await expect(page.getByTestId('edit-change-id')).toBeVisible();
  const [station] = await get(members);
  expect(station).toMatchObject({
    device_name: 'Panel A',
    driver_config: { slaveId: 1 },
  });
  const acceptedSignals = await get('/point/list');
  expect(acceptedSignals.map((v: { key: string }) => v.key).toSorted()).toEqual(
    ['p_0', 'p_1', 'p_2'],
  );
  const device = `/device/${station.id}`;
  const side = intent(await review(owner, 'device', 2));
  const stale = intent(await review(device, 'point', 2));
  expect(await get(members)).toHaveLength(1);
  const applied = await submit(side);
  expect(applied.status(), await applied.text()).toBe(200);
  const staleConfirmation = await submit(stale);
  expect(staleConfirmation.status()).toBe(409);
  expect(await get('/point/list')).toHaveLength(3);
  expect(await get(members)).toHaveLength(2);
  const selected = intent(await review(device, 'point', 3));
  const published = await submit(selected);
  expect(published.status(), await published.text()).toBe(200);
  expect(await get('/point/list')).toHaveLength(4);
  const action = await review(device, 'action', 4);
  expect(action.channels).toMatchObject([{ actions: { added: 1 } }]);
  expect(action.control_targets).toBe(1);
  const run = intent(action);
  const db = new DatabaseSync(resolve(gateway.directory, 'data/ng-gateway.db'));
  try {
    db.exec(
      "CREATE TRIGGER cancel_workbook BEFORE INSERT ON configuration_change BEGIN SELECT RAISE(ABORT,'cancel workbook');END;",
    );
    const interruptedReply = await submit(run);
    expect(interruptedReply.status()).toBe(500);
    expect(db.prepare('SELECT COUNT(*) AS n FROM action').get()).toEqual({
      n: 0,
    });
    expect(
      db
        .prepare(
          'SELECT desired_revision FROM channel_configuration WHERE channel_id=?',
        )
        .get(channel.id),
    ).toEqual({ desired_revision: 4 });
    db.exec('DROP TRIGGER cancel_workbook');
    const finished = await submit(run);
    expect(finished.status(), await finished.text()).toBe(200);
    const replayReply = await submit(run);
    expect(replayReply.status()).toBe(200);
    expect(db.prepare('SELECT COUNT(*) AS n FROM action').get()).toEqual({
      n: 1,
    });
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM control_operation').get(),
    ).toEqual({ n: 0 });
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM configuration_change').get(),
    ).toEqual({ n: 5 });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
  await gateway.restart();
  const fresh = await loginAdmin(request, gateway, password);
  expect(
    await api(
      request,
      gateway,
      fresh,
      'GET',
      `/action/by-device/${station.id}`,
    ),
  ).toMatchObject([
    { command: 'align', inputs: [{ key: 'left' }, { key: 'right' }] },
  ]);
  expect(
    await api(
      request,
      gateway,
      fresh,
      'GET',
      `/commissioning/changes/${run.change_id}`,
    ),
  ).toMatchObject({
    change_id: run.change_id,
    channels: [{ channel_id: channel.id, target_revision: '5' }],
  });
});

test('quick reviews and unfinished setup retain independent bounded capacity across cancellation, expiry and restart', async ({
  gateway,
  request,
  page,
}) => {
  test.setTimeout(95_000);
  const { token: original, password } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    original,
    'driver',
    'ng_driver_iec104',
  );
  await gateway.restart(undefined, () =>
    appendFileSync(
      resolve(gateway.directory, 'gateway.toml'),
      '\n[general.commissioning]\nmax_drafts=2\npreview_ttl_secs=5\n',
    ),
  );
  let token = await loginAdmin(request, gateway, password);
  const get = (path: string) => api(request, gateway, token, 'GET', path);
  const invoke = (method: string, path: string, data?: unknown) =>
    request.fetch(`${gateway.origin}/api${path}`, {
      method,
      data,
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
    });
  const [driver] = await get('/driver/list');
  const station = {
    name: 'Capacity fixture',
    driver_id: driver.id,
    status: 1,
    collection_type: 0,
    report_type: 0,
    period: null,
    connection_policy: {},
    driver_config: {
      host: '127.0.0.1',
      port: 2404,
      autoStartupGeneralInterrogation: false,
    },
  };
  const quick = (request_id = randomUUID()) =>
    invoke(
      'POST',
      `/channel?${new URLSearchParams({ request_id, expected: 'new' })}`,
      station,
    );
  const root = '/commissioning/drafts';
  const begin = () =>
    invoke('POST', root, {
      request_id: randomUUID(),
      protocol: 'iec104',
      devices: [],
    });
  const release = (v: CommissioningEditView, id: string) =>
    invoke(
      'DELETE',
      `/commissioning/edits/${v.draft_id}/previews/${v.preview_id}?request_id=${
        id
      }`,
    );
  const capacity = async (
    reply: Awaited<ReturnType<typeof invoke>>,
    kind: string,
  ) => {
    expect(reply.status(), await reply.text()).toBe(429);
    expect(await reply.json()).toMatchObject({
      error: 'EngineeringCapacity',
      resource: kind,
    });
  };
  const [one, two] = await Promise.all([begin(), begin()]);
  expect([one.status(), two.status()].toSorted()).toEqual([200, 429]);
  const chosen = one.status() === 200 ? one : two;
  const createdBody = await chosen.json();
  const first = createdBody.data;
  await capacity(one.status() === 429 ? one : two, 'onboarding_sessions');
  const app = await get(`${root}/${first.draft_id}`);
  expect(BigInt(app.expires_ms) - BigInt(Date.now())).toBeLessThanOrEqual(
    60_100n,
  );
  const id = randomUUID();
  const prepared = await quick(id);
  expect(prepared.status(), await prepared.text()).toBe(200);
  const initialReviewBody = await prepared.json();
  const v: CommissioningEditView = initialReviewBody.data;
  const status = async () => {
    const options = await get('/commissioning/options');
    return options.capacity;
  };
  const full = await status();
  expect(full).toMatchObject({
    onboarding: { limit: '1', used: '1', available: '0' },
    previews: { limit: '1', used: '1', available: '0' },
  });
  expect(BigInt(full.preview_bytes)).toBeGreaterThan(0n);
  const repeatedPreview = await quick(id);
  const repeatedBody = await repeatedPreview.json();
  expect(repeatedBody.data).toEqual(v);
  await capacity(await quick(), 'quick_previews');
  const wrongCancellation = await release(v, randomUUID());
  expect(wrongCancellation.status()).toBe(404);
  const unfinishedSet = await get(`${root}?scope=editable`);
  expect(
    unfinishedSet.items.map((item: { draft_id: string }) => item.draft_id),
  ).toEqual([first.draft_id]);
  const confirmedCancellation = await release(v, id);
  expect(confirmedCancellation.status()).toBe(200);
  expect(await status()).toMatchObject({
    previews: { available: '1' },
    preview_bytes: '0',
    onboarding: { available: '0' },
  });
  const duplicateCancellation = await release(v, id);
  expect(duplicateCancellation.status()).toBe(404);
  const abandonedSetup = await invoke(
    'DELETE',
    `${root}/${first.draft_id}?expected_draft_rev=1`,
  );
  expect(abandonedSetup.status()).toBe(200);
  const issued = await quick();
  expect(issued.status(), await issued.text()).toBe(200);
  const issuedBody = await issued.json();
  const last = issuedBody.data;
  await capacity(await quick(), 'quick_previews');
  const admitted = await begin();
  expect(admitted.status(), await admitted.text()).toBe(200);
  const admittedBody = await admitted.json();
  const real = admittedBody.data;
  await capacity(await begin(), 'onboarding_sessions');
  expect(await get('/channel/list')).toEqual([]);
  await enterWorkspace(page, gateway, password);
  await expect(page.getByTestId('capacity-onboarding')).toContainText('1 / 1');
  await page.getByTestId('protocol-iec104').click();
  await page.getByTestId('create-draft').click();
  await expect(page.getByText(/未完成接入已达上限/)).toBeVisible();
  await page.getByTestId('all-drafts').click();
  await page.getByTestId(`draft-${real.draft_id}`).click();
  await expect(page.getByTestId('step-connection')).toBeVisible();
  await expect(page.getByTestId('setup-expires')).toBeVisible();
  await expect
    .poll(() => Date.now(), { timeout: 8000 })
    .toBeGreaterThanOrEqual(Number(last.expires_ms));
  const input = randomUUID();
  const after = await quick(input);
  expect(after.status(), await after.text()).toBe(200);
  const restoredBody = await after.json();
  const pending: CommissioningEditView = restoredBody.data;
  const confirmation = {
    draft_id: pending.draft_id,
    change_id: randomUUID(),
    draft_rev: pending.draft_rev,
    preview_id: pending.preview_id,
    preview_digest: pending.preview_digest,
    confirmed_reconnect_channels: [],
  };
  const publication = await invoke(
    'POST',
    '/commissioning/changes',
    confirmation,
  );
  expect(publication.status(), await publication.text()).toBe(200);
  const priorCancellation = await release(pending, input);
  expect(priorCancellation.status()).toBe(404);
  await page.goto(`${gateway.origin}/#/southward/channel`);
  const target = page
    .locator('tr')
    .filter({ hasText: station.name })
    .filter({ has: page.getByRole('switch') });
  await target.getByRole('switch').click();
  await expect(page.getByTestId('edit-publish')).toBeEnabled();
  const occupiedStatus = await status();
  expect(occupiedStatus.previews.available).toBe('0');
  const cancelled = page.waitForResponse(
    (r) =>
      r.request().method() === 'DELETE' &&
      r.url().includes('/commissioning/edits/'),
  );
  await page.getByTestId('edit-close').click();
  const cancelResponse = await cancelled;
  expect(cancelResponse.status()).toBe(200);
  const releasedStatus = await status();
  expect(releasedStatus.previews.available).toBe('1');
  await gateway.restartAfterCrash();
  token = await loginAdmin(request, gateway, password);
  const resumedDraft = await get(`${root}/${real.draft_id}`);
  expect(resumedDraft.draft_rev).toBe('1');
  const recoveredChange = await get(
    `/commissioning/changes/${confirmation.change_id}`,
  );
  expect(recoveredChange.channels).toMatchObject([
    { target_revision: '1', state: 'disabled' },
  ]);
  const installedChannels = await get('/channel/list');
  expect(installedChannels.length).toBe(1);
  const db = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
    { readOnly: true },
  );
  try {
    expect(
      db
        .prepare(
          "SELECT count(*) n FROM commissioning_draft WHERE state='editing' AND protocol IS NULL",
        )
        .get(),
    ).toMatchObject({ n: 0 });
    expect(
      db
        .prepare('SELECT history>0 AS saved,edits FROM commissioning_storage')
        .get(),
    ).toMatchObject({ saved: 1, edits: 0 });
    expect(
      db.prepare('SELECT count(*) n FROM control_operation').get(),
    ).toMatchObject({ n: 0 });
  } finally {
    db.close();
  }
});

test('default onboarding and quick edit pools keep the last seat for another authorized engineer', async ({
  gateway,
  request,
}) => {
  test.setTimeout(85_000);
  const { token: admin } = await initializeAdmin(request, gateway);
  await installNativeArtifact(
    request,
    gateway,
    admin,
    'driver',
    'ng_driver_iec104',
  );
  const [driver] = await api(request, gateway, admin, 'GET', '/driver/list');
  const grant = (scope: string) => ({
    kind: 'scope',
    resource: scope,
    operation: 'access',
  });
  const code = 'COMMISSIONING_CAPACITY_FIXTURE';
  await api(request, gateway, admin, 'POST', '/role', {
    name: 'Station maintainer',
    code,
    type: 1,
  });
  const rolePage = await api(
    request,
    gateway,
    admin,
    'GET',
    `/role/page?code=${code}`,
  );
  const [role] = rolePage.records;
  const policy = `/role/${role.id}/permissions`;
  await api(request, gateway, admin, 'PUT', policy, [
    grant('channel:create'),
    grant('engineering:write'),
  ]);
  const username = 'commissioning_fixture';
  const initial = `First login ${randomUUID()}`;
  const changed = `Maintenance ${randomUUID()}`;
  await api(request, gateway, admin, 'POST', '/user', {
    username,
    password: initial,
    nickname: 'Engineer',
  });
  const userPage = await api(
    request,
    gateway,
    admin,
    'GET',
    `/user/page?username=${username}`,
  );
  const [account] = userPage.records;
  await api(request, gateway, admin, 'PUT', `/user/${account.id}/roles`, [
    role.id,
  ]);
  const login = async (password: string) => {
    const reply = await request.post(`${gateway.origin}/api/auth/login`, {
      headers: { 'X-Gateway-Contract': 'boot' },
      data: { username, password, request_id: randomUUID() },
    });
    expect(reply.status()).toBe(200);
    const loginBody = await reply.json();
    return String(loginBody.data.token);
  };
  await api(request, gateway, await login(initial), 'PUT', '/auth/password', {
    old_password: initial,
    new_password: changed,
  });
  const operator = await login(changed);
  const root = '/commissioning/drafts';
  const station = {
    name: 'Capacity review',
    driver_id: driver.id,
    status: 1,
    collection_type: 0,
    report_type: 0,
    period: null,
    connection_policy: {},
    driver_config: {
      host: '127.0.0.1',
      port: 2404,
      autoStartupGeneralInterrogation: false,
    },
  };
  const send = (token: string, method: string, path: string, data?: unknown) =>
    request.fetch(`${gateway.origin}/api${path}`, {
      method,
      data,
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Gateway-Contract': 'boot',
        Origin: gateway.origin,
      },
    });
  const get = (token: string, path: string) =>
    api(request, gateway, token, 'GET', path);
  const quick = (token: string, id = randomUUID()) =>
    send(
      token,
      'POST',
      `/channel?${new URLSearchParams({ expected: 'new', request_id: id })}`,
      station,
    );
  const setup = (token: string) =>
    send(token, 'POST', root, {
      protocol: 'iec104',
      request_id: randomUUID(),
      devices: [],
    });
  const take = async (response: Awaited<ReturnType<typeof send>>) => {
    expect(response.status(), await response.text()).toBe(200);
    const responseBody = await response.json();
    return responseBody.data;
  };
  const refused = async (
    response: Awaited<ReturnType<typeof send>>,
    resource: string,
  ) => {
    expect(response.status(), await response.text()).toBe(429);
    expect(await response.json()).toMatchObject({
      error: 'EngineeringCapacity',
      resource,
    });
  };
  const capacity = async (token: string) => {
    const options = await get(token, '/commissioning/options');
    return options.capacity;
  };
  const release = (item: CommissioningEditView, id: string) =>
    `/commissioning/edits/${item.draft_id}/previews/${
      item.preview_id
    }?request_id=${id}`;
  const close = (id: string) => `${root}/${id}?expected_draft_rev=1`;
  const first = await take(await setup(admin));
  for (let n = 1; n < 95; n++) await take(await setup(admin));
  await refused(await setup(admin), 'onboarding_sessions');
  const original = randomUUID();
  const saved = await take(await quick(admin, original));
  for (let n = 1; n < 31; n++) await take(await quick(admin));
  await refused(await quick(admin), 'quick_previews');
  expect(await capacity(admin)).toMatchObject({
    onboarding: { limit: '96', used: '95', available: '0' },
    previews: { limit: '32', used: '31', available: '0' },
  });
  expect(await capacity(operator)).toMatchObject({
    onboarding: { available: '1' },
    previews: { available: '1' },
  });
  const foreignList = await get(operator, `${root}?scope=editable`);
  expect(foreignList.items).toHaveLength(0);
  const otherPreviewCancellation = await send(
    operator,
    'DELETE',
    release(saved, original),
  );
  expect(otherPreviewCancellation.status()).toBe(404);
  const otherSetupCancellation = await send(
    operator,
    'DELETE',
    close(first.draft_id),
  );
  expect(otherSetupCancellation.status()).toBe(404);
  const [stationSetup, another] = await Promise.all([
    setup(operator),
    quick(operator, original),
  ]);
  const other = await take(stationSetup);
  const preview = await take(another);
  expect(preview.draft_id).not.toBe(saved.draft_id);
  await refused(await setup(operator), 'onboarding_sessions');
  await refused(await quick(operator), 'quick_previews');
  expect(await capacity(admin)).toMatchObject({
    onboarding: { used: '96' },
    previews: { used: '32' },
  });
  await take(await send(admin, 'DELETE', release(saved, original)));
  await take(await send(admin, 'DELETE', close(first.draft_id)));
  expect(await capacity(admin)).toMatchObject({
    onboarding: { available: '1' },
    previews: { available: '1' },
  });
  await take(await send(operator, 'DELETE', release(preview, original)));
  await take(await send(operator, 'DELETE', close(other.draft_id)));
  const remainingList = await get(operator, `${root}?scope=editable`);
  expect(remainingList.items).toHaveLength(0);
  expect(await get(admin, '/channel/list')).toHaveLength(0);
});
