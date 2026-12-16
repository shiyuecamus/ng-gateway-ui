import type { ChildProcess } from 'node:child_process';

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const SDK = '8.0.426';
const HEX = /^[a-f0-9]{64}$/;
const ASSEMBLIES = ['Cip', 'Connections', 'Logix', 'Protocol'];
const RUNNER = 'TemplatePeer';
const VARIANTS = ['counted', 'direct', 'packed'];

function input(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing reference input ${name}`);
  return value;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected a reference object');
  return value as Record<string, unknown>;
}

function exact(actual: string[], expected: string[]) {
  const names = expected.toSorted();
  if (
    actual.length !== names.length ||
    actual.toSorted().some((value, index) => value !== names[index])
  )
    throw new Error('Unexpected reference members');
}

async function checked(path: string, expected: unknown) {
  const meta = await lstat(path);
  if (
    typeof expected !== 'string' ||
    !HEX.test(expected) ||
    !meta.isFile() ||
    meta.size > 64 * 1024 * 1024 ||
    (await realpath(path)) !== path
  )
    throw new Error(`Invalid reference file ${path}`);
  const data = await readFile(path);
  if (
    data.length !== meta.size ||
    createHash('sha256').update(data).digest('hex') !== expected
  )
    throw new Error(`Changed reference file ${path}`);
  return data;
}

/** Bind the role before spawning the independently compiled, loopback-only listener. */
export async function scalarReference(direct: boolean) {
  const role = direct ? 'direct' : 'counted';
  const file = input(
    direct ? 'NG_EIP_DIRECT_REFERENCE_PEER' : 'NG_EIP_REFERENCE_PEER',
  );
  const directory = dirname(file);
  const receipt = resolve(directory, 'cip-reference.json');
  const digest = input('NG_EIP_SCALAR_MANIFEST_SHA256');
  const bytes = await checked(receipt, digest);
  const manifest = object(JSON.parse(bytes.toString('utf8')));
  const variants = object(manifest.variants);
  exact(Object.keys(variants), VARIANTS);
  if (
    manifest.commit !== '7712ed7f1ee05ba0ebfca641b3f5c43da52a66ed' ||
    manifest.fixture_spec_sha256 !==
      '22b68c81b1f158317217c1f69cbd603b0bc9cda6b67d66b598cc5df210668323' ||
    manifest.loopback_header_sha256 !==
      '96d0af91e0f3f7388c5c00f51a983872b315130d210638e6d8c069cc233b7739' ||
    manifest.listener_build_sha256 !==
      'f00627e1523c3ed5a6012dda6fde8191dd25ba1276d783b2b32fcddfc18b75c8' ||
    file !== resolve(directory, `cip-${role}-peer`)
  )
    throw new Error('Incorrect scalar reference identity');
  const hashes = new Set<unknown>();
  for (const variant of VARIANTS) {
    const record = object(variants[variant]);
    const name = `cip-${variant}-peer`;
    if (record.binary !== name || hashes.has(record.sha256))
      throw new Error('Wrong scalar reference variant');
    await checked(resolve(directory, name), record.sha256);
    hashes.add(record.sha256);
  }
  return file;
}

/** Require the complete managed output, including indirect references and generated XML. */
export async function logixReference() {
  const path = input('NG_EIP_LOGIX_REFERENCE_MANIFEST');
  const sha = input('NG_EIP_LOGIX_REFERENCE_SHA256');
  const root = dirname(path);
  const bytes = await checked(path, sha);
  const record = object(JSON.parse(bytes.toString('utf8')));
  const qualified = object(record.qualified);
  const source = object(record.source);
  const tool = object(record.toolchain);
  const directory = resolve(root, 'artifacts');
  const sdk = resolve(root, 'sdk');
  const dotnet = resolve(sdk, 'dotnet');
  const os = process.platform === 'darwin' ? 'osx' : process.platform;
  if (
    source.commit !== '2e0b6bb25991c48945bf8642ff03c5bc78f77228' ||
    source.program_sha256 !==
      'b6a4b94bed761009cda753e818e1242053569f4ac5a0fa5eaa72ef669a06bec8' ||
    source.qualification_sha256 !==
      '54db2ed24a14738877efea67bfe3cdc85e8930b0fd91da2cf10ae6cf493371b3' ||
    source.patch_sha256 !==
      '1b3daac95693f5e1cfd731599a2830a5917a1ca681928e343b110d4b5e55b22a' ||
    qualified.directory !== directory ||
    tool.dotnet !== dotnet ||
    tool.version !== SDK ||
    !['linux', 'osx'].includes(os) ||
    !['arm64', 'x64'].includes(process.arch) ||
    tool.rid !== `${os}-${process.arch}`
  )
    throw new Error('Unexpected Logix source, host or SDK');
  const files = object(qualified.files);
  const expected = [
    RUNNER,
    `${RUNNER}.deps.json`,
    `${RUNNER}.dll`,
    `${RUNNER}.pdb`,
    `${RUNNER}.runtimeconfig.json`,
    'UPSTREAM-LICENSE',
    ...ASSEMBLIES.flatMap((name) =>
      ['dll', 'pdb', 'xml'].map((ext) => `EthernetIPSharp.${name}.${ext}`),
    ),
  ].toSorted();
  exact(Object.keys(files), expected);
  exact(await readdir(directory), expected);
  if (
    files['UPSTREAM-LICENSE'] !==
    '9c36708791f871dd68a825a2a7b7bc79c9592e43aed0c0875e46c94dd14022f0'
  )
    throw new Error('Unexpected managed license');
  for (const name of expected)
    await checked(resolve(directory, name), files[name]);
  const pairs = expected.map(
    (name) => `${JSON.stringify(name)}: ${JSON.stringify(files[name])}`,
  );
  const cohort = createHash('sha256')
    .update(`{${pairs.join(', ')}}`)
    .digest('hex');
  if (qualified.cohort !== cohort)
    throw new Error('Incorrect Logix cohort digest');
  await checked(dotnet, tool.sha256);
  const env = {
    DOTNET_CLI_HOME: resolve(root, 'cli'),
    DOTNET_CLI_TELEMETRY_OPTOUT: '1',
    DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE: '1',
    DOTNET_MULTILEVEL_LOOKUP: '0',
    DOTNET_NOLOGO: '1',
    DOTNET_ROOT: sdk,
    HOME: resolve(root, 'cli'),
    NUGET_PACKAGES: resolve(root, 'packages'),
    TMPDIR: resolve(root, 'temporary'),
  };
  const version = await promisify(execFile)(dotnet, ['--version'], {
    cwd: root,
    env,
    timeout: 15_000,
    maxBuffer: 65_536,
  });
  if (version.stdout.trim() !== SDK || version.stderr.trim())
    throw new Error('Wrong running Logix SDK');
  await checked(path, sha);
  return { cohort, directory, dotnet, env };
}

/** Capture exit before the first asynchronous readiness check. Always wait after escalation. */
export function observeReference(child: ChildProcess, timeoutMs: number) {
  let failed: Error | undefined;
  child.on('error', (error) => {
    failed ??= error;
  });
  const closed = new Promise<null | number>((resolveExit) => {
    child.once('close', (status) => resolveExit(status));
  });
  return async () => {
    const early = child.exitCode !== null || child.signalCode !== null;
    const timer = new AbortController();
    try {
      if (!early) {
        child.stdin?.end();
        child.kill('SIGINT');
      }
      const status = await Promise.race([
        closed,
        delay(timeoutMs, 'timeout', { signal: timer.signal }),
      ]);
      if (status === 'timeout') {
        child.kill('SIGKILL');
        await closed;
        throw new Error('Timed out waiting for the reference process to stop');
      }
      if (failed) throw failed;
      if (early || status !== 0)
        throw new Error(
          `Unexpected reference exit ${status}/${child.signalCode}`,
        );
    } finally {
      timer.abort();
    }
  };
}
