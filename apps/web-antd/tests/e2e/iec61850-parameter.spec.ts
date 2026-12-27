import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

import { expect } from '@playwright/test';

import { channelCreateRequest } from '../../src/api/core/channel-update';
import {
  api,
  initializeAdmin,
  installNativeArtifact,
  publishFixture,
  test,
} from './gateway';

const peerBinary = process.env.NG_IEC61850_PEER_BIN;
const peerSource = process.env.NG_IEC61850_PEER_SOURCE;
test.skip(
  !peerBinary || !peerSource,
  'Requires the fixed-commit independent libIEC61850 peer',
);

test('IEC parameter Write uses durable control authority and appears in operator history', async ({
  gateway,
  page,
  request,
}) => {
  test.setTimeout(120_000);
  if (!peerBinary || !peerSource)
    throw new Error('Missing independent peer inputs');
  const commit = execFileSync('git', ['-C', peerSource, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  expect(commit).toBe('a13961110b8238d2d8ea577c1fb7592ba3017ad8');
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const address = reservation.address();
  if (!address || typeof address === 'string') throw new Error('No peer port');
  const port = address.port;
  reservation.close();
  await once(reservation, 'close');
  const peer = spawn(peerBinary, ['server-parameter', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let peerErrors = '';
  peer.stderr.on('data', (chunk) => {
    peerErrors += String(chunk);
  });
  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        let output = '';
        peer.stdout.on('data', (chunk) => {
          output += String(chunk);
          if (output.includes('READY\n')) resolve();
        });
        peer.once('exit', (code) =>
          reject(
            new Error(`Independent peer exited early: ${code} ${peerErrors}`),
          ),
        );
      }),
      delay(5000).then(() => {
        throw new Error(`Independent peer did not become ready: ${peerErrors}`);
      }),
    ]);

    const { token, password } = await initializeAdmin(request, gateway);
    await installNativeArtifact(
      request,
      gateway,
      token,
      'driver',
      'ng_driver_iec61850',
    );
    const drivers = await api(request, gateway, token, 'GET', '/driver/list');
    const driver = drivers.find(
      (candidate: { driverType: string }) =>
        candidate.driverType === 'iec61850',
    );
    expect(driver).toBeTruthy();

    expect(
      await publishFixture(
        request,
        gateway,
        token,
        'POST',
        '/channel',
        channelCreateRequest({
          name: 'iec-parameter-loopback',
          driverId: driver.id,
          collectionType: 1,
          period: 500,
          reportType: 0,
          connectionPolicy: {
            connectTimeoutMs: 5000,
            readTimeoutMs: 1000,
            writeTimeoutMs: 1000,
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
        }),
      ),
    ).toHaveProperty('change_id');
    const channels = await api(request, gateway, token, 'GET', '/channel/list');
    const channel = channels.find(
      (candidate: { name: string }) =>
        candidate.name === 'iec-parameter-loopback',
    );
    expect(channel).toBeTruthy();
    expect(
      await publishFixture(request, gateway, token, 'POST', '/device', {
        channel_id: channel.id,
        device_name: 'IEC parameter IED',
        device_type: 'independent-peer',
        driver_config: { logicalDevice: 'SampleIEDDevice1' },
      }),
    ).toHaveProperty('change_id');
    const devices = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/${channel.id}/sub-devices`,
    );
    const device = devices.find(
      (candidate: { device_name: string }) =>
        candidate.device_name === 'IEC parameter IED',
    );
    expect(device).toBeTruthy();
    const pointBase = {
      device_id: device.id,
      data_type: 5,
      unit: null,
      min_value: null,
      max_value: null,
      transform_data_type: null,
      transform_scale: null,
      transform_offset: null,
      transform_negate: false,
    };
    expect(
      await publishFixture(request, gateway, token, 'POST', '/point', {
        ...pointBase,
        name: 'Setpoint observation',
        key: 'setpoint-read',
        type: 1,
        access_mode: 0,
        driver_config: {
          kind: 'read',
          configuration: {
            objectReference: 'SampleIEDDevice1/LLN0.Setpoint.setVal',
            functionalConstraint: 'SP',
            valuePath: [],
          },
        },
      }),
    ).toHaveProperty('change_id');
    expect(
      await publishFixture(request, gateway, token, 'POST', '/point', {
        ...pointBase,
        name: 'Setpoint write',
        key: 'setpoint-write',
        type: 0,
        access_mode: 1,
        driver_config: {
          kind: 'parameterWrite',
          configuration: {
            objectReference: 'SampleIEDDevice1/LLN0.Setpoint.setVal',
            functionalConstraint: 'SP',
          },
        },
      }),
    ).toHaveProperty('change_id');
    const points = await api(request, gateway, token, 'GET', '/point/list');
    const point = points.find(
      (candidate: { key: string }) => candidate.key === 'setpoint-write',
    );
    expect(point).toBeTruthy();
    await expect
      .poll(
        async () => {
          const current = await api(
            request,
            gateway,
            token,
            'GET',
            `/channel/detail/${channel.id}`,
          );
          return (
            current.configuration?.state === 'active' &&
            current.configuration?.applied_revision ===
              current.configuration?.desired_revision
          );
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    const active = await api(
      request,
      gateway,
      token,
      'GET',
      `/channel/detail/${channel.id}`,
    );

    const authorityId = randomUUID();
    const authority = await api(
      request,
      gateway,
      token,
      'POST',
      '/control/authorities',
      { authorityId, label: 'Fixed libIEC61850 parameter peer' },
    );
    await api(
      request,
      gateway,
      token,
      'POST',
      `/control/authorities/${authorityId}/verify`,
      {
        expectedRevision: authority.revision,
        reason: 'Fixed-commit local MMS peer verified',
        evidence: { commit, port },
      },
    );
    const route = await api(
      request,
      gateway,
      token,
      'PUT',
      `/control/routes/${device.id}`,
      {
        authorityId,
        channelId: channel.id,
        expectedRevision: null,
        reason: 'Bind IEC parameter FCDA to the verified peer',
        routeSnapshot: { logicalDevice: 'SampleIEDDevice1', port },
      },
    );
    await api(
      request,
      gateway,
      token,
      'POST',
      `/control/routes/${device.id}/verify`,
      {
        expectedRevision: route.revision,
        reason: 'SP setVal FCDA verified online',
        evidence: { fcda: 'LLN0$SP$Setpoint$setVal' },
      },
    );

    const key = randomUUID();
    const intent = {
      operation: 'point_write',
      expected_channel_id: channel.id,
      expected_device_id: device.id,
      expected_configuration_revision: active.configuration.applied_revision,
      target_id: point.id,
      input: 123,
      idempotency_key: key,
      timeout_ms: 3000,
    };
    const accepted = await api(
      request,
      gateway,
      token,
      'POST',
      '/control/operations',
      intent,
    );
    await expect
      .poll(
        async () => {
          const details = await api(
            request,
            gateway,
            token,
            'GET',
            `/control/operations/${accepted.operation_id}`,
          );
          return details.operation.state;
        },
        { timeout: 10_000 },
      )
      .toBe('serviceAccepted');
    const retry = await api(
      request,
      gateway,
      token,
      'POST',
      '/control/operations',
      intent,
    );
    expect(retry.operation_id).toBe(accepted.operation_id);
    const conflict = await request.post(
      `${gateway.origin}/api/control/operations`,
      {
        headers: {
          'X-Gateway-Contract': 'boot',
          Authorization: `Bearer ${token}`,
        },
        data: { ...intent, input: 124 },
      },
    );
    expect(conflict.status()).toBe(409);
    const history = await api(
      request,
      gateway,
      token,
      'GET',
      '/control/operations?audience=mine',
    );
    expect(
      history.items.some(
        (operation: { operation_id: string }) =>
          operation.operation_id === accepted.operation_id,
      ),
    ).toBe(true);

    await page.goto(`${gateway.origin}/#/auth/login`);
    await page
      .getByPlaceholder('请输入用户名', { exact: true })
      .fill('system_admin');
    await page.getByPlaceholder('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'login', exact: true }).click();
    await expect(page).toHaveURL(/\/home/);
    await page.goto(`${gateway.origin}/#/maintenance/device-operations`);
    await expect(page.getByText('操作历史与未决记录')).toBeVisible();
  } finally {
    if (peer.exitCode === null && peer.signalCode === null) {
      const exited = once(peer, 'exit');
      peer.kill('SIGTERM');
      await exited;
    }
  }
});
