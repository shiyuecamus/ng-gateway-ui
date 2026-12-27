import type { APIRequestContext } from '@playwright/test';
import type { ChildProcess } from 'node:child_process';

import type { CommissioningChangeView } from '../../src/api/generated/commissioning-change-view';
import type { CommissioningEditView } from '../../src/api/generated/commissioning-edit-view';

import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, resolve } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { finished } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

import { test as base, expect } from '@playwright/test';

const workspaceRoot = resolve(import.meta.dirname, '../../../../..');
const uiStore = resolve(
  process.env.NG_UI_ARTIFACT_STORE ?? resolve(workspaceRoot, 'target/e2e-ui'),
);
const uiMode = process.env.NG_TEST_UI_MODE ?? 'filesystem';
if (uiMode !== 'filesystem' && uiMode !== 'embedded') {
  throw new Error('NG_TEST_UI_MODE must be filesystem or embedded');
}

/** A fresh real binary, SQLite database and production UI for each journey. */
export interface Gateway {
  uiMode: 'embedded' | 'filesystem';
  uiTree: string;
  origin: string;
  directory: string;
  launchDirectory: string;
  workingDirectory: () => Promise<string>;
  bootstrapPassword: string;
  restart: (
    trustEnvironment?: BrokerTrustEnvironment,
    inspectStopped?: () => void,
  ) => Promise<void>;
  restartAfterCrash: () => Promise<void>;
}

/** Grow only the inert history in a stopped, otherwise fresh private test installation.
 * The public HTTP operations under test have no direct access to this helper. */
export async function seedPublishedSources(
  gateway: Gateway,
  previous: number,
  count: number,
) {
  if (previous < 0 || previous >= count || count > 50_000)
    throw new Error('Invalid historical source range');
  const dbFile = resolve(gateway.directory, 'data/ng-gateway.db');
  const earlier = '00000000-0000-4000-8200-';
  await gateway.restart(undefined, () => {
    const db = new DatabaseSync(dbFile);
    try {
      db.exec('BEGIN IMMEDIATE');
      const start = previous + 1;
      db.prepare(
        `WITH RECURSIVE ids(n) AS (SELECT ? UNION ALL SELECT n+1 FROM ids WHERE n<?)
          INSERT INTO commissioning_draft(draft_id,installation_id,owner,request_id,request_digest,protocol,revision,state,target,created_ms,expires_ms)
          SELECT printf('00000000-0000-4000-8200-%012d',n),installation_id,98201,
                 printf('00000000-0000-4000-8200-%012d',n),zeroblob(32),'iec104',1,'published',json_object(),1,2
            FROM gateway_boot,ids`,
      ).run(start, count);
      const lower = earlier + String(start).padStart(12, '0');
      const upper = earlier + String(count).padStart(12, '0');
      const source = db
        .prepare(
          `INSERT INTO commissioning_source(source_id,draft_id,draft_revision,sealed,kind,label,digest,scope,
          entries,charged_bytes,complete,gaps,created_ms)
          SELECT draft_id,draft_id,1,1,'manual','x',zeroblob(32),json_object(),1,512,1,0,1
            FROM commissioning_draft WHERE draft_id BETWEEN ? AND ?`,
        )
        .run(lower, upper);
      expect(source.changes).toBe(count - previous);
      const rows = db
        .prepare(
          `INSERT INTO commissioning_candidate(source_id,ordinal,parent,native_id,purpose,bulk_read,label,descriptor)
          SELECT source_id,1,'s','k','point',1,'x',json_object('x',printf('%0112d',1))
            FROM commissioning_source WHERE source_id BETWEEN ? AND ?`,
        )
        .run(lower, upper);
      expect(rows.changes).toBe(count - previous);
      expect(
        db
          .prepare(
            'SELECT min(charge) lo,max(charge) hi FROM commissioning_candidate',
          )
          .get(),
      ).toEqual({ lo: 253, hi: 253 });
      expect(
        db.prepare('SELECT used FROM commissioning_storage').get(),
      ).toEqual({ used: count * (258 + 512) });
      db.exec('COMMIT');
    } finally {
      db.close();
    }
  });
}

interface BrokerTrustEnvironment {
  file?: string;
  directory?: string;
}

function nativeArtifactDirectory() {
  const directory = process.env.NG_TEST_NATIVE_ARTIFACT_DIR;
  if (!directory) {
    throw new Error(
      'Set NG_TEST_NATIVE_ARTIFACT_DIR to a published xtask cohort or run pnpm test:e2e',
    );
  }
  return resolve(directory);
}

async function nativeArtifact(name: string) {
  const suffix = process.platform === 'darwin' ? 'dylib' : 'so';
  const file = resolve(nativeArtifactDirectory(), `lib${name}.${suffix}`);
  await access(file);
  return file;
}

export async function loginAdmin(
  request: APIRequestContext,
  gateway: Gateway,
  password: string,
) {
  const response = await request.post(`${gateway.origin}/api/auth/login`, {
    headers: { 'X-Gateway-Contract': 'boot' },
    data: { username: 'system_admin', password, request_id: randomUUID() },
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  return body.data.token as string;
}

export async function initializeAdmin(
  request: APIRequestContext,
  gateway: Gateway,
) {
  const bootstrap = await loginAdmin(
    request,
    gateway,
    gateway.bootstrapPassword,
  );
  const password = `Browser administrator ${randomUUID()}`;
  await api(request, gateway, bootstrap, 'PUT', '/auth/password', {
    old_password: gateway.bootstrapPassword,
    new_password: password,
  });
  return { token: await loginAdmin(request, gateway, password), password };
}

export async function installNativeArtifact(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  kind: 'driver' | 'plugin',
  name: string,
) {
  const file = await nativeArtifact(name);
  const response = await request.post(`${gateway.origin}/api/${kind}/install`, {
    headers: {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${token}`,
    },
    multipart: {
      file: {
        name: basename(file),
        mimeType: 'application/octet-stream',
        buffer: await readFile(file),
      },
    },
  });
  expect(response.status(), `${kind} install: ${await response.text()}`).toBe(
    200,
  );
  const installed = await response.json();
  expect(installed.data).toBe(true);
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    throw new Error('Gateway exited before owned shutdown');
  }
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  const timer = new AbortController();
  try {
    const result = await Promise.race([
      exited,
      delay(15_000, undefined, { signal: timer.signal }),
    ]);
    if (result === undefined) {
      child.kill('SIGKILL');
      await exited;
      throw new Error('Gateway did not confirm shutdown within 15 seconds');
    }
    expect(result[0], 'Gateway must join its owners before exiting').toBe(0);
  } finally {
    timer.abort();
  }
}

export const test = base.extend<{
  controlLimits:
    | undefined
    | { maxBindingBytes: number; maxPending: number; maxRequestBytes: number };
  engineeringMaxSourceWork: number | undefined;
  gateway: Gateway;
  gatewayDirectory: string;
  runtimeStorageBytes: number | undefined;
}>({
  controlLimits: [undefined, { option: true }],
  engineeringMaxSourceWork: [undefined, { option: true }],
  runtimeStorageBytes: [undefined, { option: true }],
  // This dependency also runs its teardown when Gateway initialization fails.
  gatewayDirectory: async ({ browserName }, use) => {
    const directory = await mkdtemp(
      resolve(tmpdir(), `ng-auth-browser-${browserName}-`),
    );
    try {
      await use(directory);
    } finally {
      await rm(directory, { force: true, recursive: true, maxRetries: 3 });
    }
  },
  gateway: async (
    {
      request,
      controlLimits,
      engineeringMaxSourceWork,
      gatewayDirectory: directory,
      runtimeStorageBytes,
    },
    use,
  ) => {
    const binary = resolve(nativeArtifactDirectory(), 'ng-gateway-bin');
    await access(binary);
    const architecture = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
    const platform =
      process.platform === 'darwin' ? 'apple-darwin' : 'unknown-linux-gnu';
    const validator = resolve(
      process.env.NG__GENERAL__ENGINEERING__VALIDATOR_PATH ??
        resolve(
          workspaceRoot,
          'target/xsd-validator',
          `${architecture}-${platform}`,
          'xmllint',
        ),
    );
    await access(validator);
    const selection = await readFile(resolve(uiStore, 'CURRENT'), 'utf8');
    const uiTree = selection.trim();
    const listener = createServer();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string')
      throw new Error('No test port');
    const port = address.port;
    listener.close();
    await once(listener, 'close');
    const launcher = resolve(directory, 'launcher');
    await mkdir(launcher);
    const launchDirectory = await realpath(launcher);
    await symlink(directory, resolve(launcher, 'installed'), 'dir');
    const config = resolve(directory, 'gateway.toml');
    const controlSection = controlLimits
      ? `[general.control]
max_request_bytes = ${controlLimits.maxRequestBytes}
max_binding_bytes = ${controlLimits.maxBindingBytes}
max_pending = ${controlLimits.maxPending}
`
      : '';
    const runtimeSection = runtimeStorageBytes
      ? `[general.runtime]
storage_bytes = ${runtimeStorageBytes}
`
      : '';
    const sourceWorkSetting =
      engineeringMaxSourceWork === undefined
        ? ''
        : `max_source_work = ${engineeringMaxSourceWork}\n`;
    await writeFile(
      config,
      `[general]
runtime_dir = "installed/launcher/.."
[general.capabilities]
max_pending = 1
${controlSection}${runtimeSection}[general.engineering]
validator_path = ${JSON.stringify(validator)}
${sourceWorkSetting}[web]
host = "127.0.0.1"
port = ${port}
workers = 2
[web.ui]
enabled = true
mode = "${uiMode}"
filesystem_root = ${JSON.stringify(uiStore)}
[web.authentication]
request_timeout_ms = 15000
login_account_burst = 64
login_burst = 128
`,
    );
    const baseEnvironment = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith('NG_')),
    );
    await promisify(execFile)(binary, ['--init-empty', '--config', config], {
      cwd: launchDirectory,
      env: baseEnvironment,
      timeout: 60_000,
    });
    const log = createWriteStream(resolve(directory, 'gateway.log'), {
      mode: 0o600,
    });
    const launch = (trust?: BrokerTrustEnvironment) => {
      const environment = { ...baseEnvironment };
      if (trust) {
        delete environment.SSL_CERT_FILE;
        delete environment.SSL_CERT_DIR;
        if (trust.file) environment.SSL_CERT_FILE = trust.file;
        if (trust.directory) environment.SSL_CERT_DIR = trust.directory;
      }
      return spawn(binary, ['--config', config], {
        cwd: launchDirectory,
        env: environment,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    };
    let child = launch();
    function pipeLogs() {
      child.stdout?.pipe(log, { end: false });
      child.stderr?.pipe(log, { end: false });
    }
    pipeLogs();
    const origin = `http://127.0.0.1:${port}`;
    async function ready() {
      await expect
        .poll(
          async () => {
            if (child.exitCode !== null || child.signalCode !== null)
              throw new Error(`Gateway failed; log: ${directory}/gateway.log`);
            try {
              const response = await request.get(
                `${origin}/api/user/userinfo`,
                {
                  headers: { 'X-Gateway-Contract': 'boot' },
                  timeout: 500,
                },
              );
              return response.status();
            } catch {
              return 0;
            }
          },
          { timeout: 20_000 },
        )
        .toBe(401);
    }
    async function relaunch(trustEnvironment?: BrokerTrustEnvironment) {
      child = launch(trustEnvironment);
      pipeLogs();
      await ready();
    }
    async function restart(
      trustEnvironment?: BrokerTrustEnvironment,
      inspectStopped?: () => void,
    ) {
      await stop(child);
      try {
        inspectStopped?.();
      } finally {
        await relaunch(trustEnvironment);
      }
    }
    async function restartAfterCrash() {
      expect(child.exitCode).toBeNull();
      expect(child.signalCode).toBeNull();
      const closed = once(child, 'close');
      expect(child.kill('SIGKILL')).toBe(true);
      expect(await closed).toEqual([null, 'SIGKILL']);
      await relaunch();
    }
    let completed = false;
    try {
      await ready();
      const credential = JSON.parse(
        await readFile(
          resolve(
            directory,
            'data/ng-gateway.db.identity/bootstrap-admin.json',
          ),
          'utf8',
        ),
      );
      await use({
        uiMode,
        uiTree,
        origin,
        directory,
        launchDirectory,
        workingDirectory: async () => {
          const pid = child.pid;
          if (!pid)
            throw new Error('The isolated Gateway has no process identifier');
          if (process.platform === 'linux')
            return realpath(await readlink(`/proc/${pid}/cwd`));
          const cwd = await promisify(execFile)('/usr/sbin/lsof', [
            '-a',
            '-p',
            String(pid),
            '-d',
            'cwd',
            '-Fn',
          ]);
          const name = cwd.stdout
            .split('\n')
            .find((line) => line.startsWith('n'))
            ?.slice(1);
          if (!name)
            throw new Error(
              'The kernel did not report the running Gateway working directory',
            );
          return realpath(name);
        },
        bootstrapPassword: credential.password,
        restart,
        restartAfterCrash,
      });
      completed = true;
    } finally {
      try {
        if (
          completed ||
          (child.exitCode === null && child.signalCode === null)
        ) {
          await stop(child);
        }
      } finally {
        log.end();
        await finished(log);
      }
    }
  },
});

export async function api(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  method: string,
  path: string,
  data?: unknown,
) {
  const response = await request.fetch(`${gateway.origin}/api${path}`, {
    method,
    data,
    headers: {
      'X-Gateway-Contract': 'boot',
      Authorization: `Bearer ${token}`,
      Origin: gateway.origin,
    },
  });
  const status = response.status();
  let diagnostic = `${method} ${path}`;
  if (status !== 200) {
    const text = await response.text();
    diagnostic += `: ${text.slice(0, 1024)}`;
  }
  expect(status, diagnostic).toBe(200);
  const body = await response.json();
  return body.data;
}

/** Real negative requests must reach the intended model or safety guard. */
export function newChannelProposal(gateway: Gateway) {
  return `${gateway.origin}/api/channel?request_id=${randomUUID()}&expected=new`;
}

export async function currentProposal(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  resource: 'action' | 'channel' | 'device' | 'point',
  channel: number,
) {
  const baseline = await fixtureBasis(
    request,
    gateway,
    token,
    'PUT',
    '/channel',
    { id: channel },
  );
  return `${gateway.origin}/api/${resource}?${new URLSearchParams({
    request_id: randomUUID(),
    expected: baseline,
  })}`;
}

/** Submit a correctly confirmed stop to the physical occupancy fence of this isolated channel. */
export async function stopDuringUncertainControl(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  channel: number,
) {
  const data = { id: channel, status: 1 };
  const path = '/channel/change-status';
  const expected = await fixtureBasis(
    request,
    gateway,
    token,
    'PUT',
    path,
    data,
  );
  const headers = {
    'X-Gateway-Contract': 'boot',
    Authorization: `Bearer ${token}`,
    Origin: gateway.origin,
  };
  const proposal = await request.put(
    `${gateway.origin}/api${path}?${new URLSearchParams({
      request_id: randomUUID(),
      expected,
    })}`,
    { headers, data },
  );
  if (proposal.status() === 409) return proposal;
  expect(proposal.status(), await proposal.text()).toBe(200);
  const { data: review }: { data: CommissioningEditView } =
    await proposal.json();
  expect(review.reconnect_channels).toEqual([channel]);
  expect(review.channels).toMatchObject([
    { channel_id: channel, activation: 'disabled' },
  ]);
  return request.post(`${gateway.origin}/api/commissioning/changes`, {
    headers,
    data: {
      change_id: randomUUID(),
      draft_id: review.draft_id,
      draft_rev: review.draft_rev,
      preview_id: review.preview_id,
      preview_digest: review.preview_digest,
      confirmed_reconnect_channels: [channel],
    },
  });
}

/** Assemble a fresh, isolated fixture. Concurrent-editor cases pass the original snapshot explicitly. */
export async function fixtureBasis(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  method: string,
  path: string,
  data: unknown,
): Promise<string> {
  if (method === 'POST' && path === '/channel') return 'new';
  const body = data as Record<string, number>;
  let channel: number | undefined;
  if (path.startsWith('/channel')) channel = body.id;
  else if (path === '/device') channel = body.channel_id;
  else if (path === '/point' || path === '/action') {
    const device = await api(
      request,
      gateway,
      token,
      'GET',
      `/device/detail/${body.device_id}`,
    );
    channel = device.channel_id;
  }
  if (!channel) throw new Error(`Unknown setup edit ${method} ${path}`);
  const detail = await api(
    request,
    gateway,
    token,
    'GET',
    `/channel/detail/${channel}`,
  );
  expect(detail.id).toBe(channel);
  expect(detail.configuration.desired_revision).toMatch(/^[1-9]\d*$/);
  return `${channel}@${detail.configuration.desired_revision}`;
}

/** Publish a reviewed test installation, verifying durable identity and activation at each step. */
export async function publishFixture(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  method: string,
  path: string,
  data: unknown,
  original?: string,
): Promise<CommissioningChangeView> {
  const expected =
    original ??
    (await fixtureBasis(request, gateway, token, method, path, data));
  const query = new URLSearchParams({ expected, request_id: randomUUID() });
  const preview: CommissioningEditView = await api(
    request,
    gateway,
    token,
    method,
    `${path}?${query}`,
    data,
  );
  expect(preview.channels).toHaveLength(1);
  const target = preview.channels[0];
  if (!target) throw new Error('Missing reviewed channel');
  expect(
    target.expected === null
      ? 'new'
      : `${target.channel_id}@${target.expected}`,
  ).toBe(expected);
  const change_id = randomUUID();
  const result: CommissioningChangeView = await api(
    request,
    gateway,
    token,
    'POST',
    '/commissioning/changes',
    {
      change_id,
      draft_id: preview.draft_id,
      draft_rev: preview.draft_rev,
      preview_id: preview.preview_id,
      preview_digest: preview.preview_digest,
      confirmed_reconnect_channels: preview.reconnect_channels,
    },
  );
  const deletion =
    method === 'DELETE' && path === `/channel/${target.channel_id}`;
  expect(target.activation === 'removed').toBe(deletion);
  expect(result).toMatchObject({
    change_id,
    channels: [
      {
        channel_id: target.channel_id,
        target_revision: target.target,
        desired: deletion ? null : target.target,
        ...(deletion ? { applied: null, state: null } : {}),
      },
    ],
  });
  return result;
}
