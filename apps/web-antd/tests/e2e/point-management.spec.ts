import type { ActionCreateRequest } from '../../src/api/generated/action-create-request';
import type { ActionDetailView } from '../../src/api/generated/action-detail-view';
import type { DeviceDetailView } from '../../src/api/generated/device-detail-view';
import type { PointCreateRequest } from '../../src/api/generated/point-create-request';
import type { PointDetailView } from '../../src/api/generated/point-detail-view';
import type { PointPageView } from '../../src/api/generated/point-page-view';

import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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

test('device, point and action fields survive create, update, SQLite close and same-installation restart', async ({
  gateway,
  request,
}) => {
  expect(await gateway.workingDirectory()).toBe(gateway.launchDirectory);
  const admin = await initializeAdmin(request, gateway);
  let token = admin.token;
  await installNativeArtifact(
    request,
    gateway,
    token,
    'driver',
    'ng_driver_modbus',
  );
  const drivers = await api(request, gateway, token, 'GET', '/driver/list');
  const driver = drivers.find(
    (entry: { driverType: string }) => entry.driverType === 'modbus',
  );
  expect(driver).toBeTruthy();
  const name = 'Point contract fixture';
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
      collectionType: 1,
      period: 1000,
      reportType: 0,
      connectionPolicy: {
        connectTimeoutMs: 1000,
        readTimeoutMs: 1000,
        writeTimeoutMs: 1000,
      },
      driverConfig: {
        connection: { kind: 'tcp', host: '127.0.0.1', port: 502 },
        byteOrder: 0,
        wordOrder: 0,
      },
    }),
  );
  const channels = await api(request, gateway, token, 'GET', '/channel/list');
  const channel = channels.find(
    (entry: { name: string }) => entry.name === name,
  );
  expect(channel).toBeTruthy();
  await publishFixture(request, gateway, token, 'POST', '/device', {
    channel_id: channel.id,
    device_name: 'Sensor',
    device_type: 'modbus',
    driver_config: { slaveId: 1 },
  });
  const devices: DeviceDetailView[] = await api(
    request,
    gateway,
    token,
    'GET',
    `/channel/${channel.id}/sub-devices`,
  );
  expect(devices).toHaveLength(1);
  const device = devices[0];
  if (!device) throw new Error('The created device has no identifier');
  expect(device).toEqual({
    id: device.id,
    channel_id: channel.id,
    device_name: 'Sensor',
    device_type: 'modbus',
    status: 0,
    driver_config: { slaveId: 1 },
  });
  const deviceAfterUpdate = {
    ...device,
    device_name: 'Kilopascal sensor',
    driver_config: { slaveId: 2 },
  };
  expect(
    await publishFixture(request, gateway, token, 'PUT', '/device', {
      id: device.id,
      channel_id: channel.id,
      device_name: deviceAfterUpdate.device_name,
      device_type: device.device_type,
      driver_config: deviceAfterUpdate.driver_config,
    }),
  ).toHaveProperty('change_id');
  const checkDevice = async () => {
    expect(
      await api(request, gateway, token, 'GET', `/device/detail/${device.id}`),
    ).toEqual(deviceAfterUpdate);
    expect(
      await api(
        request,
        gateway,
        token,
        'GET',
        `/channel/${channel.id}/sub-devices`,
      ),
    ).toEqual([deviceAfterUpdate]);
    const devicePage = await api(
      request,
      gateway,
      token,
      'GET',
      `/device/page?channel_id=${channel.id}`,
    );
    expect(devicePage.records).toEqual([deviceAfterUpdate]);
    expect(devicePage.total).toBe('1');
  };
  await checkDevice();
  const create = {
    device_id: device.id,
    name: 'Gauge',
    key: 'pressure',
    type: 1,
    data_type: 4,
    access_mode: 2,
    unit: 'kPa',
    min_value: -13.25,
    max_value: 154.5,
    transform_data_type: 10,
    transform_scale: 0.125,
    transform_offset: 3.5,
    transform_negate: true,
    driver_config: { functionCode: 3, address: 11, quantity: 1 },
  } satisfies PointCreateRequest;
  const unexpected = await request.post(
    `${gateway.origin}/api/point?request_id=${randomUUID()}&expected=${channel.id}@3`,
    {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
      },
      data: { ...create, minValue: 13 },
    },
  );
  expect(unexpected.status()).toBe(400);
  expect(await api(request, gateway, token, 'GET', '/point/list')).toEqual([]);
  expect(
    await publishFixture(request, gateway, token, 'POST', '/point', create),
  ).toHaveProperty('change_id');
  const list: PointDetailView[] = await api(
    request,
    gateway,
    token,
    'GET',
    '/point/list',
  );
  expect(list).toHaveLength(1);
  const id = list[0]?.id;
  if (id === undefined) throw new Error('The created point has no identifier');
  const read = async (expected: PointDetailView) => {
    expect(
      await api(request, gateway, token, 'GET', `/point/detail/${id}`),
    ).toEqual(expected);
    expect(await api(request, gateway, token, 'GET', '/point/list')).toEqual([
      expected,
    ]);
    const page: PointPageView = await api(
      request,
      gateway,
      token,
      'GET',
      `/point/page?device_id=${expected.device_id}&key=pressure`,
    );
    expect(page.total).toBe('1');
    expect(page.records).toEqual([expected]);
  };
  const created = { id, ...create };
  await read(created);
  // Keep the unspecified upper bound and transform, clear the unit and set a non-default minimum.
  const {
    unit: _unit,
    max_value: _max,
    min_value: _min,
    transform_scale: _scale,
    transform_offset: _offset,
    transform_data_type: _type,
    ...required
  } = create;
  expect(
    await publishFixture(request, gateway, token, 'PUT', '/point', {
      id,
      ...required,
      unit: null,
      min_value: -12.75,
    }),
  ).toHaveProperty('change_id');
  const expected = { ...created, unit: null, min_value: -12.75 };
  await read(expected);
  const parameter = {
    name: 'Register',
    key: 'target',
    data_type: 4,
    required: true,
    default_value: 31,
    max_value: 100,
    min_value: -17,
    transform_data_type: 10,
    transform_scale: 0.5,
    transform_offset: 2,
    transform_negate: true,
    driver_config: { functionCode: 6, address: 13, quantity: 1 },
  } as const;
  const action = {
    target: { kind: 'parameters' as const },
    device_id: device.id,
    name: 'Original write',
    command: 'native-writes',
    inputs: [parameter],
  } satisfies ActionCreateRequest;
  const rejectedParameter = await request.post(
    `${gateway.origin}/api/action?request_id=${randomUUID()}&expected=${channel.id}@5`,
    {
      headers: {
        'X-Gateway-Contract': 'boot',
        Authorization: `Bearer ${token}`,
      },
      data: { ...action, inputs: [{ ...parameter, minValue: 0 }] },
    },
  );
  expect(rejectedParameter.status()).toBe(400);
  expect(await api(request, gateway, token, 'GET', '/action/list')).toEqual([]);
  expect(
    await publishFixture(request, gateway, token, 'POST', '/action', action),
  ).toHaveProperty('change_id');
  const actionList: ActionDetailView[] = await api(
    request,
    gateway,
    token,
    'GET',
    `/action/by-device/${device.id}`,
  );
  const actionId = actionList[0]?.id;
  if (actionId === undefined)
    throw new Error('The created action has no identifier');
  const checkAction = async (record: ActionDetailView) => {
    for (const route of [
      '/action/list',
      `/action/by-device/${device.id}?sort_by=name&sort_order=asc`,
    ]) {
      expect(await api(request, gateway, token, 'GET', route)).toEqual([
        record,
      ]);
    }
    expect(
      await api(request, gateway, token, 'GET', `/action/detail/${actionId}`),
    ).toEqual(record);
    const page = await api(
      request,
      gateway,
      token,
      'GET',
      `/action/page?device_id=${device.id}`,
    );
    expect(page.total).toBe('1');
    expect(page.records).toEqual([record]);
  };
  await checkAction({ ...action, id: actionId });
  const revised = {
    ...parameter,
    min_value: -19,
    max_value: null,
    transform_offset: 3.25,
  };
  const finalAction = {
    ...action,
    id: actionId,
    name: 'Revised write',
    inputs: [revised],
  };
  expect(
    await publishFixture(
      request,
      gateway,
      token,
      'PUT',
      '/action',
      finalAction,
    ),
  ).toHaveProperty('change_id');
  await checkAction(finalAction);
  const path = resolve(gateway.directory, 'data/ng-gateway.db');
  const before = statSync(path, { bigint: true });
  await gateway.restart(undefined, () => {
    const sql = new DatabaseSync(path, { readOnly: true });
    try {
      const storedDevice = sql
        .prepare(
          'SELECT id,channel_id,device_name,device_type,status,driver_config FROM device WHERE id=?',
        )
        .get(device.id);
      expect({
        ...storedDevice,
        driver_config: JSON.parse(String(storedDevice?.driver_config)),
      }).toEqual(deviceAfterUpdate);
      const storedAction = sql
        .prepare(
          'SELECT id,device_id,name,command,inputs,target FROM action WHERE id=?',
        )
        .get(actionId);
      expect({
        ...storedAction,
        inputs: JSON.parse(String(storedAction?.inputs)),
        target: JSON.parse(String(storedAction?.target)),
      }).toEqual({
        ...finalAction,
        inputs: [
          {
            name: revised.name,
            key: revised.key,
            dataType: revised.data_type,
            required: revised.required,
            defaultValue: revised.default_value,
            maxValue: revised.max_value,
            minValue: revised.min_value,
            transformDataType: revised.transform_data_type,
            transformScale: revised.transform_scale,
            transformOffset: revised.transform_offset,
            transformNegate: revised.transform_negate,
            driverConfig: revised.driver_config,
          },
        ],
      });
      const row = sql
        .prepare(
          'SELECT id,device_id,name,key,type,data_type,access_mode,unit,min_value,max_value,transform_data_type,transform_scale,transform_offset,transform_negate,driver_config FROM point WHERE id=?',
        )
        .get(id);
      expect(row).toBeTruthy();
      expect({
        ...row,
        transform_negate: row?.transform_negate === 1,
        driver_config: JSON.parse(String(row?.driver_config)),
      }).toEqual({
        ...expected,
        // SQLite v4 stores binary64 bits. The HTTP readbacks still require numbers.
        min_value: 'f:c029800000000000',
        max_value: 'f:4063500000000000',
      });
    } finally {
      sql.close();
    }
  });
  const after = statSync(path, { bigint: true });
  expect([after.dev, after.ino]).toEqual([before.dev, before.ino]);
  expect(await gateway.workingDirectory()).toBe(gateway.launchDirectory);
  token = await loginAdmin(request, gateway, admin.password);
  await checkDevice();
  await checkAction(finalAction);
  await read(expected);
});
