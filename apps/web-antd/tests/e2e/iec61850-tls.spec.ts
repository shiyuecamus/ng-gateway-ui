import type { APIRequestContext, Page } from '@playwright/test';

import type { Gateway } from './gateway';

import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';

import { expect } from '@playwright/test';

import {
  channelConnectionRequest,
  channelCreateRequest,
  channelFormPolicy,
  channelUpdateRequest,
} from '../../src/api/core/channel-update';
import { openIecDraft } from './commissioning-workspace';
import {
  api,
  currentProposal,
  initializeAdmin,
  installNativeArtifact,
  publishFixture,
  test,
} from './gateway';
import { tlsFixture, tlsMmsPeer } from './iec61850-tls-peer';
import {
  acquireMms,
  reviewIec,
  stageWorksheet,
  submitIec,
} from './mms-association';

const engineering = '/engineering/iec61850';
const fixturePath = resolve(
  import.meta.dirname,
  '../../../../../ng-gateway-protocols/iec61850/tests/fixtures/scl/engineering.scd',
);
const association = {
  callingTransport: '0001',
  calledTransport: '0001',
  callingSession: '0001',
  calledSession: '0001',
  callingPresentation: '00000001',
  calledPresentation: '00000001',
};

/** Observe active page transitions without retaining a superseded Animation promise. */
async function settlePageAnimations(page: Page) {
  await expect
    .poll(() =>
      page.locator('html').evaluate(
        (element: {
          ownerDocument: {
            getAnimations: () => {
              effect: null | { getTiming: () => { iterations: number } };
              playState: string;
            }[];
          };
        }) =>
          element.ownerDocument
            .getAnimations()
            .filter(
              (animation) =>
                animation.playState === 'running' &&
                animation.effect?.getTiming().iterations !== Infinity,
            ).length,
      ),
    )
    .toBe(0);
}

async function capability(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  channel: number,
  revision: string,
  id: string,
  payload: unknown,
) {
  const response = await request.post(
    `${gateway.origin}/api/channel/${channel}/capabilities/${encodeURIComponent(id)}`,
    {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
        'X-Gateway-Configuration-Revision': revision,
      },
      data: payload,
    },
  );
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

const connectionPolicy = {
  connectTimeoutMs: 5000,
  readTimeoutMs: 1000,
  writeTimeoutMs: 1000,
  backoff: {
    initialIntervalMs: 100,
    maxIntervalMs: 1000,
    randomizationFactor: 0,
    multiplier: 2,
    maxAttempts: 1,
  },
};

test('MMS mutual TLS preserves real MMS, public identity, immutable rotation, revocation and restart', async ({
  gateway,
  request,
  page,
}) => {
  test.skip(
    !process.env.NG_IEC61850_NATIVE_TLS_PEER,
    'Requires the fixed independent native TLS/MMS peer',
  );
  test.setTimeout(180_000);
  const pki = await tlsFixture(gateway.directory);
  const peer = await tlsMmsPeer(pki.root);
  try {
    const security = await pki.security('client', 'tls13');
    const reference = (f: { path: string; sha256: string }) =>
      `{path=${JSON.stringify(f.path)},sha256="${f.sha256}"}`;
    await gateway.restart(undefined, () =>
      appendFileSync(
        resolve(gateway.directory, 'gateway.toml'),
        `
[[general.commissioning.isolated_targets]]
protocol="iec61850"
endpoint="127.0.0.1:${peer.port}"
source_ip="127.0.0.1"
interface="${process.platform === 'darwin' ? 'lo0' : 'lo'}"
[general.commissioning.isolated_targets.mms_tls]
serverName="${security.serverName}"
clientCertificate=${reference(security.clientCertificate)}
privateKey=${reference(security.privateKey)}
trustAnchors=[${security.trustAnchors.map((item) => reference(item)).join(',')}]
revocationLists=[${security.revocationLists.map((item) => reference(item)).join(',')}]
revocationIssuers=[${security.revocationIssuers.map((item) => reference(item)).join(',')}]
versions=["tls13"]
materialCheckIntervalMs=${security.materialCheckIntervalMs}
materialTimeoutMs=${security.materialTimeoutMs}
`,
      ),
    );
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec61850',
    );
    const drivers = await api(request, gateway, token, 'GET', '/driver/list');
    const source = await readFile(fixturePath);
    const upload = await request.post(
      `${gateway.origin}/api${engineering}/assets`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        multipart: {
          file: {
            name: 'reviewed.scd',
            mimeType: 'application/xml',
            buffer: source,
          },
        },
      },
    );
    expect(upload.status(), await upload.text()).toBe(201);
    const uploadBody = await upload.json();
    const digest = uploadBody.data.digest;
    const target = (attribute: string) => ({
      domain: 'PlantDomain',
      logical_node: 'GGIO1',
      path: [
        { name: 'Ind', indices: [] },
        { name: attribute, indices: [] },
      ],
    });
    const draft = {
      acquisition: {
        protocol: 'mms' as const,
        contract: {
          substitution: [],
          manufacturer: null,
          model: null,
          firmware: null,
          domains: ['PlantDomain'],
          documents: [],
          parts: [],
        },
        mapping: {
          server: 0,
          access_point: 'Main',
          points: [
            {
              name: 'status',
              key: 'status',
              type: 1,
              unit: null,
              purpose: {
                kind: 'read',
                value: target('stVal'),
                quality: target('q'),
                source_time: target('t'),
              },
            },
          ],
          reports: [],
        },
      },

      target: { kind: 'create' },
      channel: {
        name: 'mms-mtls',
        driver_id: drivers[0].id,
        status: 0,
        period: 1000,
        report_type: 0,
        connection_policy: channelConnectionRequest(connectionPolicy),
        connection_config: {
          protocol: 'mms',
          transport: {
            kind: 'tls',
            host: '127.0.0.1',
            port: peer.port,
            security,
          },
          association,
        },
      },
    };
    const invalidDraft = structuredClone(draft);
    invalidDraft.channel.connection_config.transport.security.privateKey.sha256 =
      '0'.repeat(64);
    const untrusted = await api(
      request,
      gateway,
      token,
      'POST',
      '/commissioning/drafts',
      { protocol: 'iec61850', request_id: randomUUID() },
    );
    const invalidPreview = await request.post(
      `${gateway.origin}/api${engineering}/assets/${digest}/drafts/${untrusted.draft_id}/revisions/1`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: invalidDraft,
      },
    );
    expect(invalidPreview.status()).toBe(422);
    expect(await invalidPreview.text()).toMatch(/original bytes changed/i);
    expect(peer.authenticated).toHaveLength(0);
    const temporary = channelCreateRequest({
      name: 'Authorized TLS draft',
      driverId: drivers[0].id,
      status: 1,
      collectionType: 1,
      period: 1000,
      reportType: 0,
      connectionPolicy,
      driverConfig: draft.channel.connection_config,
    });
    const otherProfile = {
      ...temporary,
      driver_config: {
        ...draft.channel.connection_config,
        transport: {
          ...draft.channel.connection_config.transport,
          security: { ...security, versions: ['tls12'] },
        },
      },
    };
    const different = await api(
      request,
      gateway,
      token,
      'POST',
      '/commissioning/drafts',
      { protocol: 'iec61850', request_id: randomUUID(), channel: otherProfile },
    );
    const denied = await request.post(
      `${gateway.origin}/api/commissioning/drafts/${different.draft_id}/tasks`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
          Origin: gateway.origin,
        },
        data: {
          expected_draft_rev: '1',
          mode: 'connect',
          endpoint: `127.0.0.1:${peer.port}`,
          duration_secs: 60,
        },
      },
    );
    expect(denied.status(), await denied.text()).toBe(403);
    expect(peer.authenticated).toHaveLength(0);
    const { asset } = await acquireMms(
      request,
      gateway,
      token,
      peer.port,
      { channel: temporary },
      ['PlantDomain'],
    );
    expect(asset.source.kind).toBe('draft_mms');
    expect(peer.authenticated).toHaveLength(1);
    const reviewedDraft = await reviewIec(
      request,
      gateway,
      token,
      digest,
      draft,
    );
    const receipt = await submitIec(
      request,
      gateway,
      token,
      reviewedDraft.confirmation,
    );
    expect(receipt.configuration.state).toBe('active');
    const id = receipt.publication.channel_id;
    const detail = () =>
      api(request, gateway, token, 'GET', `/channel/detail/${id}`);
    const phase = async () => {
      const current = await detail();
      return current.connection_state?.phase;
    };
    const activeRevision = async () => {
      const current = await detail();
      return [
        current.configuration?.applied_revision,
        current.connection_state?.phase,
      ];
    };
    const configurationState = async () => {
      const current = await detail();
      return current.configuration?.state;
    };
    await expect.poll(phase).toBe('Connected');
    await expect
      .poll(() =>
        api(
          request,
          gateway,
          token,
          'GET',
          `/commissioning/changes/${receipt.change.change_id}`,
        ),
      )
      .toMatchObject({
        channels: [{ verification: { qualified: 1, revision: '1' } }],
      });
    expect(peer.authenticated).toHaveLength(2);
    const originalDer = await pki.clientDer('client');
    const originalHash = createHash('sha256').update(originalDer).digest('hex');
    expect(peer.authenticated).toContainEqual({
      fingerprint: originalHash,
      protocol: 'TLSv1.3',
    });
    const identity = await capability(
      request,
      gateway,
      token,
      id,
      '1',
      'ng:southward:iec61850:tls-identity:boot',
      null,
    );
    expect(identity.mode).toBe('tls');
    expect(identity.client_certificate_sha256).toBe(originalHash);
    expect(identity.trust_material_sha256).toEqual(
      security.trustAnchors.map((reference) => reference.sha256),
    );
    expect(JSON.stringify(identity)).not.toContain(pki.root);
    expect(Object.keys(identity).some((key) => /private|key/i.test(key))).toBe(
      false,
    );

    await page.goto(`${gateway.origin}/#/auth/login`);
    await page
      .getByPlaceholder('请输入用户名', { exact: true })
      .fill('system_admin');
    await page.getByPlaceholder('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'login', exact: true }).click();
    await expect(page).toHaveURL(/\/home/);
    await page.goto(`${gateway.origin}/#/southward/channel`);
    const row = page.locator('tr').filter({ hasText: 'mms-mtls' });
    await expect(row).toBeVisible();
    await row.locator('button[code="mmsTls"]').click();
    const modal = page.getByRole('dialog');
    await expect(modal.locator(`[title="${originalHash}"]`)).toBeVisible();
    await expect(
      modal.getByText('ied.example.test', { exact: true }),
    ).toBeVisible();
    const download = page.waitForEvent('download');
    await modal
      .getByRole('button', { name: '下载客户端公开证书', exact: true })
      .click();
    const file = await download;
    expect(await readFile(await file.path())).toEqual(originalDer);
    await page.screenshot({
      path: test.info().outputPath('mms-tls-identity.png'),
      fullPage: true,
    });
    await page.keyboard.press('Escape');

    // Editing the real engineering mapping must preserve explicit TLS and its realm.
    const locales = JSON.parse(
      await readFile(
        resolve(import.meta.dirname, '../../src/locales/langs/zh-CN/page.json'),
        'utf8',
      ),
    );
    const labels = locales.southward.channel.engineering;
    const mapping = labels.mapping;
    const engineeringModal = await openIecDraft(page, gateway, id);
    await engineeringModal
      .locator('input[type=file][accept*=".scd"]')
      .setInputFiles({
        name: 'reviewed.scd',
        mimeType: 'application/xml',
        buffer: source,
      });
    await engineeringModal
      .getByRole('button', { name: 'IED1', exact: true })
      .click();
    const model = engineeringModal.getByRole('region', {
      name: labels.model,
      exact: true,
    });
    const table = model.getByRole('table');
    const node = (name: string) =>
      table.getByRole('button', { name, exact: true });
    await model
      .getByRole('button', { name: labels.accessPoints, exact: true })
      .click();
    await node('Main').click();
    await model
      .getByRole('button', { name: labels.logicalDevices, exact: true })
      .first()
      .click();
    await node('PlantDomain').click();
    await node('GGIO1').click();
    await node('Ind').click();
    await table
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'stVal', exact: true }) })
      .getByRole('button', { name: labels.addRead, exact: true })
      .click();
    await table
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'q', exact: true }) })
      .getByRole('button', { name: labels.setQuality, exact: true })
      .click();
    await table
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 't', exact: true }) })
      .getByRole('button', { name: labels.setTime, exact: true })
      .click();
    const editor = engineeringModal.getByRole('region', {
      name: mapping.title,
      exact: true,
    });
    await editor.getByLabel(mapping.pointKey, { exact: true }).fill('status');
    await editor.getByLabel(mapping.pointName, { exact: true }).fill('status');
    await editor
      .getByRole('tab', { name: mapping.channelTab, exact: true })
      .click();
    await expect(
      editor.getByRole('combobox', { name: mapping.target, exact: true }),
    ).toBeDisabled();
    const securityEditor = editor.getByLabel(mapping.tlsSecurity, {
      exact: true,
    });
    await expect(securityEditor).toBeVisible();
    await expect
      .poll(async () => JSON.parse(await securityEditor.inputValue()))
      .toEqual(security);
    const reviewed = await stageWorksheet(page, editor);
    expect(reviewed.proposal.channel.connection_config.transport).toEqual(
      draft.channel.connection_config.transport,
    );
    await page.screenshot({
      path: test.info().outputPath('mms-engineering-tls-preserved.png'),
      fullPage: true,
    });
    await page.keyboard.press('Escape');

    const original = await detail();
    const update = async (next: typeof security) =>
      publishFixture(
        request,
        gateway,
        token,
        'PUT',
        '/channel',
        channelUpdateRequest(id, {
          retainedDriverFields: [],
          name: original.name,
          driverId: original.driver_id,
          collectionType: original.collection_type,
          period: original.period,
          reportType: original.report_type,
          connectionPolicy: channelFormPolicy(original.connection_policy),
          driverConfig: {
            ...original.driver_config,
            transport: { ...original.driver_config.transport, security: next },
          },
        }),
      );
    const invalidMaterial = await request.put(
      await currentProposal(request, gateway, token, 'channel', id),
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: channelUpdateRequest(id, {
          retainedDriverFields: [],
          name: original.name,
          driverId: original.driver_id,
          collectionType: original.collection_type,
          period: original.period,
          reportType: original.report_type,
          connectionPolicy: channelFormPolicy(original.connection_policy),
          driverConfig: {
            ...original.driver_config,
            transport: {
              ...original.driver_config.transport,
              security: {
                ...security,
                privateKey: { ...security.privateKey, sha256: '0'.repeat(64) },
              },
            },
          },
        }),
      },
    );
    expect(invalidMaterial.status()).toBe(422);
    expect(await invalidMaterial.text()).toMatch(/original bytes changed/i);
    await expect.poll(activeRevision).toEqual(['1', 'Connected']);
    const rotated = await pki.security('rotated-client', 'tls12');
    await update(rotated);
    await expect.poll(activeRevision).toEqual(['2', 'Connected']);
    const rotatedHash = createHash('sha256')
      .update(await pki.clientDer('rotated-client'))
      .digest('hex');
    expect(peer.authenticated).toContainEqual({
      fingerprint: rotatedHash,
      protocol: 'TLSv1.2',
    });
    const rotatedIdentity = await capability(
      request,
      gateway,
      token,
      id,
      '2',
      'ng:southward:iec61850:tls-identity:boot',
      null,
    );
    expect(rotatedIdentity.client_certificate_sha256).toBe(rotatedHash);

    // Out-of-band changes fence the original generation; restoring a file does not reload it.
    const originalBytes = await readFile(rotated.clientCertificate.path);
    await writeFile(rotated.clientCertificate.path, 'unreviewed material');
    await expect.poll(phase).toBe('Failed');
    await writeFile(rotated.clientCertificate.path, originalBytes);
    const fenced = await detail();
    expect(fenced.configuration.applied_revision).toBe('2');
    await update(security);
    await expect.poll(activeRevision).toEqual(['3', 'Connected']);

    await pki.revokeServer();
    const currentRevocation = await pki.security(
      'client',
      'tls13',
      'revoked.crl',
    );
    await update(currentRevocation);
    await expect.poll(configurationState).toBe('failed');
    const revoked = await detail();
    expect(revoked.configuration.desired_revision).toBe('4');
    expect(revoked.configuration.applied_revision).toBe('3');
    expect(revoked.configuration.last_error).toMatch(/revok|TLS|certificate/i);
    const acceptedBeforeRollback = peer.authenticated.length;
    const rollback = await request.put(
      await currentProposal(request, gateway, token, 'channel', id),
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: channelUpdateRequest(id, {
          retainedDriverFields: [],
          name: original.name,
          driverId: original.driver_id,
          collectionType: original.collection_type,
          period: original.period,
          reportType: original.report_type,
          connectionPolicy: channelFormPolicy(original.connection_policy),
          driverConfig: {
            ...original.driver_config,
            transport: { ...original.driver_config.transport, security },
          },
        }),
      },
    );
    expect(rollback.status()).toBe(422);
    expect(await rollback.json()).toMatchObject({
      error: 'Unprocessable Entity',
      message: expect.stringContaining(
        'original CRL floor rejected complete evidence',
      ),
    });
    const rejectedRollback = await detail();
    expect(rejectedRollback.configuration.desired_revision).toBe('4');
    expect(rejectedRollback.configuration.applied_revision).toBe('3');
    expect(rejectedRollback.configuration.last_error).toMatch(
      /revok|TLS|certificate/i,
    );
    expect(peer.authenticated).toHaveLength(acceptedBeforeRollback);
    await gateway.restart();
    await expect.poll(configurationState).toBe('failed');
    const refusedAfterRestart = await detail();
    expect(refusedAfterRestart.configuration.desired_revision).toBe('4');
    expect(refusedAfterRestart.configuration.applied_revision).toBe('3');
    expect(refusedAfterRestart.configuration.last_error).toMatch(
      /revok|TLS|certificate/i,
    );
    expect(peer.authenticated).toHaveLength(acceptedBeforeRollback);
    await peer.rotateServer();
    // Only the peer changed. A second identical edit cannot manufacture a revision.
    const duplicate = await request.put(
      await currentProposal(request, gateway, token, 'channel', id),
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: channelUpdateRequest(id, {
          retainedDriverFields: [],
          name: refusedAfterRestart.name,
          driverId: refusedAfterRestart.driver_id,
          collectionType: refusedAfterRestart.collection_type,
          period: refusedAfterRestart.period,
          reportType: refusedAfterRestart.report_type,
          connectionPolicy: channelFormPolicy(
            refusedAfterRestart.connection_policy,
          ),
          driverConfig: refusedAfterRestart.driver_config,
        }),
      },
    );
    expect(duplicate.status()).toBe(409);
    expect(await duplicate.json()).toMatchObject({
      error: 'ConfigurationUnchanged',
    });
    expect(peer.authenticated).toHaveLength(acceptedBeforeRollback);
    await api(request, gateway, token, 'POST', `/channel/${id}/activate`, {
      recovery: 'reconnect',
      expectedRevision: '4',
    });
    await expect.poll(activeRevision).toEqual(['4', 'Connected']);
    await gateway.restart();
    await expect.poll(activeRevision).toEqual(['4', 'Connected']);
    const resumed = await capability(
      request,
      gateway,
      token,
      id,
      '4',
      'ng:southward:iec61850:tls-identity:boot',
      null,
    );
    expect(resumed.mode).toBe('tls');
    // Revision three restored the original client before the server was rotated.
    expect(resumed.client_certificate_sha256).toBe(originalHash);
    expect(resumed.client_certificate_sha256).not.toBe(rotatedHash);
    expect(peer.authenticated.at(-1)).toEqual({
      fingerprint: originalHash,
      protocol: 'TLSv1.3',
    });
    const saved = await api(
      request,
      gateway,
      token,
      'GET',
      `${engineering}/assets/${asset.digest}/preview?limit=1`,
    );
    expect(saved.servers[0].logical_device_count).toBeGreaterThan(0);
    const restarted = await detail();
    expect(restarted.driver_config.transport.kind).toBe('tls');
    await writeFile(
      test.info().outputPath('native-tls-credential-lifecycle.json'),
      JSON.stringify(
        {
          authenticated: peer.authenticated,
          securityEvents: peer.failures,
          originalIdentity: identity,
          rotatedIdentity,
          finalRevision: restarted.configuration,
        },
        null,
        2,
      ),
    );
  } finally {
    await peer.stop();
  }
});

test('MMS TLS report GI becomes Current and a newer durable CRL retires the active source', async ({
  gateway,
  request,
  page,
}) => {
  test.skip(
    !process.env.NG_IEC61850_NATIVE_TLS_PEER,
    'Requires the fixed independent native TLS/MMS peer',
  );
  test.setTimeout(180_000);
  const pki = await tlsFixture(gateway.directory);
  const peer = await tlsMmsPeer(pki.root);
  try {
    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec61850',
    );
    const drivers = await api(request, gateway, token, 'GET', '/driver/list');
    const original = await readFile(
      resolve(
        import.meta.dirname,
        '../../../../../ng-gateway-protocols/iec61850/tests/fixtures/scl/symbolic.scd',
      ),
      'utf8',
    );
    const selected =
      '<FCDA ldInst="LD0" prefix="" lnClass="GGIO" lnInst="1" doName="Vector" daName="mag(1).f" fc="MX" ix="1"/>';
    const source = Buffer.from(
      original.replace(
        selected,
        `${selected.replace('mag(1).f', 'mag(0).f').replace('ix="1"', 'ix="0"')}\n${selected}`,
      ),
    );
    const uploaded = await request.post(
      `${gateway.origin}/api${engineering}/assets`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        multipart: {
          file: {
            name: 'report.scd',
            mimeType: 'application/xml',
            buffer: source,
          },
        },
      },
    );
    expect(uploaded.status(), await uploaded.text()).toBe(201);
    const uploadBody = await uploaded.json();
    const digest = uploadBody.data.digest;
    const security = await pki.security('client', 'tls13');
    const target = (attribute: string) => ({
      domain: 'PlantDomain',
      logical_node: 'GGIO1',
      path: [
        { name: 'Ind', indices: [] },
        { name: attribute, indices: [] },
      ],
    });
    const draft = {
      acquisition: {
        protocol: 'mms' as const,
        contract: {
          substitution: [],
          manufacturer: null,
          model: null,
          firmware: null,
          domains: ['PlantDomain'],
          documents: [],
          parts: [],
        },
        mapping: {
          server: 0,
          access_point: 'Main',
          points: [
            {
              name: 'status',
              key: 'status',
              type: 1,
              unit: null,
              purpose: {
                kind: 'read',
                value: target('stVal'),
                quality: target('q'),
                source_time: target('t'),
              },
            },
          ],
          reports: [
            {
              domain: 'PlantDomain',
              logical_node: 'LLN0',
              report_name: 'urEvents01',
              report_id: 'ArrayEvents',
              reservation: { kind: 'ur_unreserved' },
              points: [
                {
                  point_index: 0,
                  value_member: 1,
                  quality_member: 0,
                  time_member: 5,
                },
              ],
            },
          ],
        },
      },

      target: { kind: 'create' },
      channel: {
        name: 'mms-tls-report',
        driver_id: drivers[0].id,
        status: 0,
        period: null,
        report_type: 0,
        connection_policy: channelConnectionRequest(connectionPolicy),
        connection_config: {
          protocol: 'mms',
          transport: {
            kind: 'tls',
            host: '127.0.0.1',
            port: peer.port,
            security,
          },
          association,
        },
      },
    };
    const reviewedDraft = await reviewIec(
      request,
      gateway,
      token,
      digest,
      draft,
    );
    const receipt = await submitIec(
      request,
      gateway,
      token,
      reviewedDraft.confirmation,
    );
    expect(receipt.configuration.state).toBe('active');
    const id = receipt.publication.channel_id;
    const devices = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/${id}/sub-devices`,
    );
    const locales = JSON.parse(
      await readFile(
        resolve(import.meta.dirname, '../../src/locales/langs/zh-CN/page.json'),
        'utf8',
      ),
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
      .getByText('mms-tls-report', { exact: true })
      .click();
    await page.getByRole('combobox').nth(1).press('ArrowDown');
    await page
      .locator('.ant-select-dropdown:visible')
      .getByText(devices[0].device_name, { exact: true })
      .click();
    const row = page
      .locator('tr')
      .filter({ has: page.getByText('status', { exact: true }) });
    await expect(
      row.getByText(locales.monitor.realtime.freshness.current, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      row.getByText(locales.monitor.realtime.quality.good, { exact: true }),
    ).toBeVisible();
    const stream = page.locator('[data-stream-state="synchronized"]');
    await expect(stream).toHaveText(
      locales.monitor.realtime.status.synchronized,
    );
    await expect(stream).toHaveAttribute('data-stream-version', /^[1-9]\d*$/);
    await stream.click();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    await expect(page.locator('.ant-notification-notice')).toHaveCount(0);
    await row
      .getByRole('button', {
        name: locales.monitor.realtime.facts.open.replace('{key}', 'status'),
        exact: true,
      })
      .click();
    const sourceFacts = page.locator('.monitor-quality-popover:visible');
    await expect(sourceFacts).toBeVisible();
    await expect(sourceFacts).toBeInViewport();
    await expect(sourceFacts).toContainText(
      locales.monitor.realtime.sourceMode.normal,
    );
    await expect(sourceFacts).toContainText(
      locales.monitor.realtime.table.timeValidity,
    );
    await expect(sourceFacts).toContainText(
      locales.monitor.realtime.facts.leapSecondsKnown,
    );
    await expect(sourceFacts).toContainText('iec61850.timeQuality');
    await expect(sourceFacts.locator('code').last()).toHaveText('8a');
    const qualityTrigger = row.getByRole('button', {
      name: locales.monitor.realtime.facts.open.replace('{key}', 'status'),
      exact: true,
    });
    await expect(qualityTrigger).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(qualityTrigger).toHaveAttribute('aria-expanded', 'true');
    await qualityTrigger.hover();
    await expect(qualityTrigger).toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    );
    const closeQuality = sourceFacts.getByRole('button', {
      name: locales.monitor.realtime.facts.close,
      exact: true,
    });
    await expect(closeQuality).toBeFocused();
    await expect
      .poll(async () =>
        sourceFacts.evaluate(
          (element: { getAnimations: () => unknown[] }) =>
            element.getAnimations().length,
        ),
      )
      .toBe(0);
    await expect(sourceFacts).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: test.info().outputPath('source-quality-time-facts-desktop.png'),
    });
    await closeQuality.press('Escape');
    await expect(qualityTrigger).toHaveAttribute('aria-expanded', 'false');
    await expect(qualityTrigger).toBeFocused();
    await page.screenshot({
      path: test.info().outputPath('mms-tls-report-current.png'),
    });
    await qualityTrigger.press('Enter');
    await expect(closeQuality).toBeFocused();
    await closeQuality.click();
    await page.getByRole('button', { name: 'light', exact: true }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await settlePageAnimations(page);

    await qualityTrigger.press('Enter');
    await expect(closeQuality).toBeFocused();
    await expect(sourceFacts).toBeInViewport({ ratio: 1 });
    await expect(sourceFacts).toHaveCSS('opacity', '1');
    await expect
      .poll(() =>
        sourceFacts.evaluate((element) => element.getAnimations().length),
      )
      .toBe(0);
    await page.screenshot({
      path: test.info().outputPath('source-quality-time-facts-light.png'),
    });
    await closeQuality.click();
    await page.getByRole('button', { name: 'dark', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await settlePageAnimations(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await row
      .getByRole('button', {
        name: locales.monitor.realtime.facts.open.replace('{key}', 'status'),
        exact: true,
      })
      .click();
    await expect(closeQuality).toBeFocused();
    await expect(sourceFacts).toBeInViewport({ ratio: 1 });
    await expect(
      page.locator('.monitor-quality-popover:visible'),
    ).toContainText(locales.monitor.realtime.table.timeValidity);
    await expect(
      page.locator('.monitor-quality-popover:visible'),
    ).toBeInViewport();
    await expect
      .poll(async () =>
        page
          .locator('.monitor-quality-popover:visible')
          .evaluate(
            (element: { getAnimations: () => unknown[] }) =>
              element.getAnimations().length,
          ),
      )
      .toBe(0);
    await page.screenshot({
      path: test.info().outputPath('source-quality-time-facts-narrow.png'),
    });
    await sourceFacts
      .getByText(locales.monitor.realtime.facts.unknownHint, { exact: true })
      .scrollIntoViewIfNeeded();
    await expect(sourceFacts.locator('code').last()).toBeInViewport({
      ratio: 1,
    });
    await page.screenshot({
      path: test.info().outputPath('source-quality-raw-evidence-narrow.png'),
    });
    await row
      .getByRole('button', {
        name: locales.monitor.realtime.facts.open.replace('{key}', 'status'),
        exact: true,
      })
      .click();
    await page.setViewportSize({ width: 1280, height: 720 });
    // A disabled generation may expose public metadata without revoking another source.
    const witnessConfig = {
      protocol: 'mms',
      association,
      transport: { kind: 'tls', host: '127.0.0.1', port: peer.port, security },
    };
    await publishFixture(
      request,
      gateway,
      token,
      'POST',
      '/channel',
      channelCreateRequest({
        name: 'revocation-witness',
        driverId: drivers[0].id,
        collectionType: 1,
        period: 1000,
        reportType: 0,
        connectionPolicy,
        driverConfig: witnessConfig,
      }),
    );
    const witnessList = await api(
      request,
      gateway,
      token,
      'GET',
      '/channel/list',
    );
    const witness = witnessList.find(
      (channel: { id: number; name: string }) =>
        channel.name === 'revocation-witness',
    );
    expect(witness).toBeTruthy();
    await publishFixture(
      request,
      gateway,
      token,
      'PUT',
      '/channel/change-status',
      {
        id: witness.id,
        status: 1,
      },
    );
    await pki.revokeServer();
    const currentRevocation = await pki.security(
      'rotated-client',
      'tls13',
      'revoked.crl',
    );
    await publishFixture(
      request,
      gateway,
      token,
      'PUT',
      '/channel',
      channelUpdateRequest(witness.id, {
        retainedDriverFields: [],
        name: 'revocation-witness',
        driverId: drivers[0].id,
        collectionType: 1,
        period: 1000,
        reportType: 0,
        connectionPolicy,
        driverConfig: {
          ...witnessConfig,
          transport: {
            ...witnessConfig.transport,
            security: currentRevocation,
          },
        },
      }),
    );
    const inspected = await capability(
      request,
      gateway,
      token,
      witness.id,
      '3',
      'ng:southward:iec61850:tls-identity:boot',
      null,
    );
    expect(inspected.revocation_material_sha256).toEqual(
      currentRevocation.revocationLists.map((source) => source.sha256),
    );
    // Observe several 100 ms security sweeps before authorizing the new connection.
    await page.waitForTimeout(500);
    const stillCurrent = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/detail/${id}`,
    );
    expect(stillCurrent.connection_state?.phase).toBe('Connected');
    await expect(
      row.getByText(locales.monitor.realtime.freshness.current, {
        exact: true,
      }),
    ).toBeVisible();
    // Connecting now journals the signed generation despite the peer's certificate rejection.
    await publishFixture(
      request,
      gateway,
      token,
      'PUT',
      '/channel/change-status',
      {
        id: witness.id,
        status: 0,
      },
    );
    await expect
      .poll(async () => {
        const current = await api(
          request,
          gateway,
          token,
          'GET',
          `/channel/detail/${id}`,
        );
        return current.connection_state?.phase;
      })
      .toBe('Failed');
    await expect(
      row.getByText(locales.monitor.realtime.freshness.stale, { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath('mms-tls-report-stale.png'),
      fullPage: true,
    });
    await writeFile(
      test.info().outputPath('native-tls-report-revocation.json'),
      JSON.stringify(
        {
          authenticated: peer.authenticated,
          securityEvents: peer.failures,
          inspectedPublicIdentity: inspected,
          staleAfterSignedGeneration: true,
        },
        null,
        2,
      ),
    );
  } finally {
    await peer.stop();
  }
});
