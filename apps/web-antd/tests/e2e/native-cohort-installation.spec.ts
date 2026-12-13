import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

import { expect } from '@playwright/test';

import {
  api,
  initializeAdmin,
  installNativeArtifact,
  loginAdmin,
  test,
} from './gateway';

interface Artifact {
  filename: string;
  sha256: string;
}

interface Registration {
  checksum: string;
  driverType?: string;
  pluginType?: string;
  sdkVersion: string;
}

async function workspaceSdkVersion() {
  const cwd = resolve(import.meta.dirname, '../../../../..');
  const { stdout } = await promisify(execFile)(
    'cargo',
    ['metadata', '--locked', '--offline', '--no-deps', '--format-version=1'],
    { cwd },
  );
  const {
    packages,
  }: {
    packages: { manifest_path: string; name: string; version: string }[];
  } = JSON.parse(stdout);
  const sdk = packages.filter(
    (pkg) =>
      pkg.name === 'ng-gateway-sdk' &&
      pkg.manifest_path === join(cwd, 'ng-gateway-sdk/Cargo.toml'),
  );
  const version = sdk[0]?.version;
  if (sdk.length !== 1 || !version) {
    throw new Error('Missing or ambiguous workspace SDK package');
  }
  return version;
}

const catalogue = {
  driver: [
    'cjt188',
    'dlt645',
    'dnp3',
    'ethernet-ip',
    'iec104',
    'iec61850',
    'mc',
    'modbus',
    'opcua',
    's7',
  ],
  plugin: ['kafka', 'opcua-server', 'pulsar', 'thingsboard'],
} as const;

test('Gateway installs its fourteen native libraries and restores their exact registrations', async ({
  gateway,
  request,
}) => {
  test.setTimeout(180_000);
  const directory = process.env.NG_TEST_NATIVE_ARTIFACT_DIR;
  if (!directory) throw new Error('Missing the source-built Gateway cohort');
  const sdkVersion = await workspaceSdkVersion();
  const manifest: { artifacts: Artifact[] } = JSON.parse(
    await readFile(join(directory, 'ng-plugin-build-manifest.json'), 'utf8'),
  );
  const suffix = process.platform === 'darwin' ? 'dylib' : 'so';
  const checksums = new Map(
    manifest.artifacts.map(({ filename, sha256 }) => [filename, sha256]),
  );
  const admin = await initializeAdmin(request, gateway);
  const kinds = ['driver', 'plugin'] as const;
  for (const kind of kinds) {
    for (const protocol of catalogue[kind]) {
      const library = `ng_${kind}_${protocol.replaceAll('-', '_')}`;
      await installNativeArtifact(request, gateway, admin.token, kind, library);
    }
  }

  async function registrations(token: string) {
    for (const kind of kinds) {
      const rows: Registration[] = await api(
        request,
        gateway,
        token,
        'GET',
        `/${kind}/list`,
      );
      const ids = rows.map((row) =>
        kind === 'driver' ? row.driverType : row.pluginType,
      );
      expect(ids.toSorted()).toEqual([...catalogue[kind]].toSorted());
      for (const row of rows) {
        const protocol = kind === 'driver' ? row.driverType : row.pluginType;
        if (!protocol) throw new Error(`Missing protocol in ${kind} record`);
        const file = `libng_${kind}_${protocol.replaceAll('-', '_')}.${suffix}`;
        expect(row.checksum, file).toBe(checksums.get(file));
        expect(row.sdkVersion, file).toBe(sdkVersion);
      }
    }
  }

  await registrations(admin.token);
  await gateway.restart();
  await registrations(await loginAdmin(request, gateway, admin.password));
});
