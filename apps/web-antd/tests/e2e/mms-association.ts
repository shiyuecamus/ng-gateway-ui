import type { APIRequestContext, Locator, Page } from '@playwright/test';

import type { CommissioningChangeView } from '../../src/api/generated/commissioning-change-view';
import type { Gateway } from './gateway';

import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

import { expect } from '@playwright/test';

import { api } from './gateway';

/** The host, never the HTTP client, grants exactly one loopback peer before it can be contacted. */
export async function installMmsRoute(
  gateway: Gateway,
  port: number,
  verificationSeconds?: number,
) {
  const windowPolicy =
    verificationSeconds === undefined
      ? ''
      : `\n[general.commissioning]\nverification_secs=${verificationSeconds}\n`;
  await gateway.restart(undefined, () =>
    appendFileSync(
      resolve(gateway.directory, 'gateway.toml'),
      `${windowPolicy}\n[[general.commissioning.isolated_targets]]\nprotocol="iec61850"\nendpoint="127.0.0.1:${port}"\nsource_ip="127.0.0.1"\ninterface="${process.platform === 'darwin' ? 'lo0' : 'lo'}"\n`,
    ),
  );
}

/** The staged model can belong to an unaffiliated draft or to a reviewed offline channel. */
export async function acquireMms(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  port: number,
  scope: { channel: unknown } | { channel_id: number },
  domains: string[],
) {
  const call = (method: string, path: string, data?: unknown) =>
    api(request, gateway, token, method, path, data);
  const draft = await call('POST', '/commissioning/drafts', {
    protocol: 'iec61850',
    request_id: randomUUID(),
    ...scope,
    devices: [],
  });
  const root = `/commissioning/drafts/${draft.draft_id}`;
  const session = await call('POST', `${root}/tasks`, {
    mode: 'connect',
    endpoint: `127.0.0.1:${port}`,
    duration_secs: 90,
    expected_draft_rev: '1',
  });
  const job = `/commissioning/tasks/${session.task_id}`;
  const progress = () => call('GET', job);
  const finished = async () => {
    await expect
      .poll(
        async () => {
          const state = await progress();
          return ['connecting', 'preparing', 'reading'].includes(state.phase)
            ? state.phase
            : state;
        },
        { timeout: 25_000 },
      )
      .toMatchObject({
        phase: 'connected',
        services: true,
        mms: true,
        gaps: 0,
      });
    return progress();
  };
  const active = await finished();
  const command = { draft_id: draft.draft_id, expected_draft_rev: '1' };
  await call('POST', `${job}/commands`, { ...command, operation: 'services' });
  const listed = await finished();
  expect(listed.draft_rev).toBe('2');
  expect(listed.generation).toBe(active.generation);
  const directory = await call(
    'GET',
    `${root}/entries?draft_rev=2&source_id=${listed.source_id}`,
  );
  const found = directory.entries
    .filter((row: { purpose: string }) => row.purpose === 'device')
    .map(
      (row: { configuration: { logicalDevice: string } }) =>
        row.configuration.logicalDevice,
    );
  for (const domain of domains) expect(found).toContain(domain);
  const body = {
    ...command,
    expected_draft_rev: '2',
    operation: 'mms',
    domains,
  };
  const headers = {
    'X-Gateway-Contract': 'boot',
    Authorization: `Bearer ${token}`,
    Origin: gateway.origin,
  };
  for (const bad of [
    { domains: [] },
    { domains: [domains[0], domains[0]] },
    { domains: ['LLN0$CO$SBO'] },
    { service: 'read' },
    { observed: {} },
  ]) {
    const rejected = await request.post(
      `${gateway.origin}/api${job}/commands`,
      { headers, data: { ...body, ...bad } },
    );
    expect([400, 422], await rejected.text()).toContain(rejected.status());
  }
  await call('POST', `${job}/commands`, body);
  const complete = await finished();
  expect(complete.draft_rev).toBe('3');
  expect(complete.generation).toBe(active.generation);
  const overview = await call('GET', root);
  const source = overview.sources.find(
    (item: { source_id: string }) => item.source_id === complete.source_id,
  );
  expect(source).toMatchObject({
    kind: 'mms',
    complete: true,
    gaps: 0,
    generation: active.generation,
  });
  expect(source.digest).toBe(source.asset_digest);
  const asset = await call(
    'GET',
    `/engineering/iec61850/assets/${source.digest}`,
  );
  expect(asset.source.association_epoch).toBe(active.generation);
  await call('POST', `${job}/stop`);
  await expect.poll(progress).toMatchObject({ phase: 'completed' });
  return { asset, root, draft, source };
}

export interface ProjectScope {
  channel_id?: number;
  device_id?: number;
}

/** A semantic IEC worksheet never bypasses the common impact review and receipt. */
export async function reviewIec(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  digest: string,
  proposal: unknown,
  scope: ProjectScope = {},
) {
  const call = (method: string, url: string, data?: unknown) =>
    api(request, gateway, token, method, url, data);
  const draft = await call('POST', '/commissioning/drafts', {
    request_id: randomUUID(),
    protocol: 'iec61850',
    ...scope,
  });
  const path = `/commissioning/drafts/${draft.draft_id}`;
  const staging = `/engineering/iec61850/assets/${digest}/drafts/${draft.draft_id}/revisions/${draft.draft_rev}`;
  const mapping = await call('POST', staging, proposal);
  const detail = await call('GET', path);
  expect(detail.draft_rev).toBe('2');
  expect(detail.engineering_source).toBeTruthy();
  const review = await call('POST', `${path}/preview`, {
    expected_draft_rev: detail.draft_rev,
  });
  const confirmation = {
    change_id: randomUUID(),
    draft_id: review.draft_id,
    draft_rev: review.draft_rev,
    preview_id: review.preview_id,
    preview_digest: review.preview_digest,
    confirmed_reconnect_channels: review.reconnect_channels,
  };
  return { draft, review, mapping, staging, confirmation, path };
}

/** Re-read all three committed records independently. Never turn a desired revision into success. */
export async function submitIec(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  confirmation: unknown,
) {
  const change = await api(
    request,
    gateway,
    token,
    'POST',
    '/commissioning/changes',
    confirmation,
  );
  return observedRevision(request, gateway, token, change);
}

/** Resolve the exact channel and worksheet from a change submitted through HTTP or the browser. */
async function observedRevision(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  change: CommissioningChangeView,
) {
  expect(change.channels).toHaveLength(1);
  const affected = change.channels[0];
  if (!affected) throw new Error('The channel receipt is missing');
  const read = await api(
    request,
    gateway,
    token,
    'GET',
    `/channel/detail/${affected.channel_id}`,
  );
  expect(read.configuration.desired_revision).toBe(affected.target_revision);
  expect(read.engineering_publication).toMatchObject({
    desired_revision: affected.target_revision,
  });
  const record = await api(
    request,
    gateway,
    token,
    'GET',
    `/engineering/iec61850/channels/${affected.channel_id}/contract`,
  );
  return {
    change,
    configuration: read.configuration,
    publication: read.engineering_publication,
    contract: record?.contract ?? null,
  };
}

export const association = {
  callingTransport: '0001',
  calledTransport: '0001',
  callingSession: '0001',
  calledSession: '0001',
  callingPresentation: '00000001',
  calledPresentation: '00000001',
};
const target = (path: { indices: number[]; name: string }[]) => ({
  domain: 'PlantDomain',
  logical_node: 'GGIO1',
  path,
});
export const readPoints = () => [
  {
    name: 'status',
    key: 'status',
    type: 1,
    unit: null,
    purpose: {
      kind: 'read',
      value: target([
        { name: 'Ind', indices: [] },
        { name: 'stVal', indices: [] },
      ]),
      quality: target([
        { name: 'Ind', indices: [] },
        { name: 'q', indices: [] },
      ]),
      source_time: target([
        { name: 'Ind', indices: [] },
        { name: 't', indices: [] },
      ]),
    },
  },
  {
    name: 'array',
    key: 'array-1',
    type: 0,
    unit: 'A',
    purpose: {
      kind: 'read',
      value: target([
        { name: 'Vector', indices: [] },
        { name: 'mag', indices: [1] },
        { name: 'f', indices: [] },
      ]),
      quality: null,
      source_time: null,
    },
  },
];

export function proposal(port: number) {
  return {
    acquisition: {
      protocol: 'mms' as const,
      contract: {
        substitution: [],
        manufacturer: null,
        model: null,
        firmware: null,
        domains: ['PlantDomain'],
        documents: [] as {
          digest: string;
          label: string;
          locator: null | string;
          roles: 'vendorDocumentation'[];
        }[],
        parts: [] as {
          edition: { amendment: number; major: number };
          part: 'acsi72' | 'mapping81' | 'semantics71';
          publication: string;
          sources: string[];
        }[],
      },
      mapping: {
        server: 0,
        access_point: 'Main',
        points: readPoints(),
        reports: [] as unknown[],
      },
    },
    target: { kind: 'create' },
    channel: {
      name: 'complete-publication',
      driver_id: 0,
      status: 1,
      period: 1000,
      report_type: 0,
      connection_policy: {
        connect_timeout_ms: '1000',
        read_timeout_ms: '1000',
        write_timeout_ms: '1000',
        backoff: {
          initial_interval_ms: '100',
          max_interval_ms: '1000',
          randomization_factor: 0,
          multiplier: 2,
          max_attempts: 1,
        },
      },
      connection_config: {
        protocol: 'mms',
        transport: { kind: 'tcp', host: '127.0.0.1', port },
        association,
      },
    },
  };
}

/** A successful stage creates only an editable mapping. The review cannot execute a control. */
export async function stageWorksheet(page: Page, editor: Locator) {
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      /\/engineering\/iec61850\/assets\/[0-9a-f]{64}\/drafts\/[0-9a-f-]+\/revisions\/\d+$/.test(
        r.url(),
      ),
  );
  await editor
    .getByRole('button', { name: '校验并采用映射', exact: true })
    .click();
  const staged = await response;
  expect(staged.status(), await staged.text()).toBe(200);
  await expect(
    editor.getByRole('button', { name: '预览本次变更', exact: true }),
  ).toBeEnabled();
  const stagedBody = await staged.json();
  return {
    review: stagedBody.data,
    proposal: staged.request().postDataJSON(),
  };
}

export async function publishWorksheet(
  page: Page,
  editor: Locator,
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
) {
  await editor
    .getByRole('button', { name: '预览本次变更', exact: true })
    .click();
  const publish = page.getByTestId('publish-change');
  await expect(page.getByTestId('review')).toBeVisible();
  const reconnect = page.getByTestId('agree-reconnect');
  if (await reconnect.isVisible()) {
    await expect(publish).toBeDisabled();
    await reconnect.click();
  }
  await expect(publish).toBeEnabled();
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      r.url().endsWith('/commissioning/changes'),
  );
  await publish.click();
  const completed = await response;
  expect(completed.status(), await completed.text()).toBe(200);
  const changeBody = await completed.json();
  const change = changeBody.data;
  await expect(page.getByTestId('outcome')).toContainText(change.change_id);
  return observedRevision(request, gateway, token, change);
}
