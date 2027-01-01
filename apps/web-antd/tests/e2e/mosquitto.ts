import { Buffer } from 'node:buffer';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

import { expect, test } from '@playwright/test';

/** Facts from the public northward JSON sample used by the independent peers. */
export interface NorthwardSample {
  dataTime: null | { origin: string; time: string };
  freshness: string;
  pointId: number;
  protocolTime: unknown;
  receivedTime: null | string;
  sourceQuality: unknown;
  sourceTime: null | string;
  sourceTimeStatus: string;
  stateChangedAt: string;
  timeQuality: unknown;
  updateKind: string;
  value: unknown;
}

type Purpose =
  | 'commissioning'
  | 'device-rpc'
  | 'gateway-rpc'
  | 'iec104'
  | 'modbus';

interface Binding {
  ca: null | string;
  id: string;
  image_id: string;
  owner: string;
  port: number;
  stream: string;
}

interface Event {
  mid: number;
  payload: string;
  payloadlen: number;
  qos: number;
  retain: number;
  topic: string;
  tst: string;
}

const GATEWAY_RPC = 'v1/gateway/rpc';
const DEVICE_RPC = 'v1/devices/me/rpc';
const TELEMETRY = 'v1/gateway/telemetry';
const CLIENT = 'ng-observer';
const OPTIONS = ['-h', '127.0.0.1', '-V', 'mqttv311', '-q', '1'];

async function docker(args: string[], timeout = 15_000) {
  return promisify(execFile)('docker', args, {
    timeout,
    maxBuffer: 4 * 1024 * 1024,
    encoding: 'utf8',
  });
}

/** The verifier owns the container and its port. All MQTT traffic uses the image's clients. */
export class Mosquitto {
  readonly binding: Binding;
  private readonly events: Event[] = [];
  private readonly filter: string;
  private readonly output: string;
  private readonly samples: { sample: NorthwardSample; ts: number }[] = [];
  private subscribed = false;

  constructor(private readonly purpose: Purpose) {
    const raw = process.env.NG_GATEWAY_MQTT_SERVICES;
    const directory = process.env.NG_GATEWAY_MQTT_OBSERVATIONS;
    if (!raw || !directory || !isAbsolute(directory))
      throw new Error('Missing MQTT owner');
    const binding = (JSON.parse(raw) as Partial<Record<Purpose, Binding>>)[
      purpose
    ];
    if (
      !binding ||
      !/^[a-f0-9]{64}$/.test(binding.id) ||
      !/^sha256:[a-f0-9]{64}$/.test(binding.image_id) ||
      !Number.isInteger(binding.port) ||
      binding.port < 1 ||
      binding.port > 65_535 ||
      (purpose === 'device-rpc') !== Boolean(binding.ca)
    )
      throw new Error('Invalid MQTT fixture');
    this.binding = binding;
    this.output = resolve(directory, `${purpose}.json`);
    const filters: Record<Purpose, string> = {
      'device-rpc': `${DEVICE_RPC}/response/+`,
      'gateway-rpc': GATEWAY_RPC,
      commissioning: TELEMETRY,
      iec104: TELEMETRY,
      modbus: TELEMETRY,
    };
    this.filter = filters[purpose];
  }

  async commissioned(digest: string) {
    if (this.purpose !== 'commissioning') throw new Error('Wrong observer');
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && this.events.length < 256) {
      const [event] = await this.read(1, deadline - Date.now());
      if (!event || event.topic !== TELEMETRY)
        throw new Error('Foreign MQTT observation');
      if (createHash('sha256').update(event.payload).digest('hex') === digest) {
        const rows = JSON.parse(event.payload)['Bench actuators'];
        expect(
          rows.some(
            (v: { values: { setpoint?: NorthwardSample } }) =>
              v.values.setpoint?.value === 29,
          ),
        ).toBe(true);
        return;
      }
    }
    throw new Error('Matching MQTT publication was not observed');
  }

  async connections() {
    const logs = await this.logs();
    return logs.filter((line) =>
      /New client connected from .* as (?:system-trust|app-trust|installation-app-trust) \(/.test(
        line,
      ),
    ).length;
  }

  async deviceRpc(id: number, method: string) {
    if (this.purpose !== 'device-rpc')
      throw new Error('Unexpected device request');
    await this.publish(id, `${DEVICE_RPC}/request/${id}`, {
      method,
      params: {},
    });
    const [reply] = await this.read(1);
    expect(reply?.topic).toBe(`${DEVICE_RPC}/response/${id}`);
    if (!reply) throw new Error('Missing device RPC response');
    return JSON.parse(reply.payload) as unknown;
  }

  async gatewayRpc(
    id: number,
    device: string,
    params: {
      idempotencyKey: string;
      issuedAt: string;
      pointKey: string;
      value: 1 | 'true' | boolean;
    },
  ) {
    if (this.purpose !== 'gateway-rpc')
      throw new Error('Unexpected gateway request');
    const body = { device, data: { id, method: 'ng.point.write', params } };
    await this.publish(id, GATEWAY_RPC, body);
    const [request, reply] = await this.read(2);
    if (!request || !reply) throw new Error('Missing MQTT request or response');
    expect(request.topic).toBe(GATEWAY_RPC);
    expect(reply.topic).toBe(GATEWAY_RPC);
    expect(request.payload).toBe(JSON.stringify(body));
    expect(reply.payload).not.toBe(request.payload);
    const response = JSON.parse(reply.payload);
    expect(response).toMatchObject({
      id,
      device,
      data: { accepted: expect.any(Boolean) },
    });
    expect(response.data).not.toHaveProperty('method');
    expect(response.data).not.toHaveProperty('params');
    return response as {
      data: {
        accepted: boolean;
        error?: string;
        operation?: { operationId: string; state: string };
      };
    };
  }

  observations() {
    return this.samples;
  }

  async start() {
    const { id, image_id: image, owner, port } = this.binding;
    const details = await docker(['inspect', id]);
    const [instance] = JSON.parse(details.stdout);
    expect(instance.Id).toBe(id);
    expect(instance.Image).toBe(image);
    expect(instance.State.Running).toBe(true);
    expect(instance.Config.Labels['ng-gateway.verification']).toBe(owner);
    expect(
      instance.NetworkSettings.Ports[this.binding.ca ? '8883/tcp' : '1883/tcp'],
    ).toEqual([{ HostIp: '127.0.0.1', HostPort: String(port) }]);
    const { stream } = this.binding;
    expect(isAbsolute(stream)).toBe(true);
    expect(await realpath(stream)).toBe(stream);
    this.subscribed = true;
    await this.subscription(CLIENT, this.filter);
    return port;
  }

  async stop() {
    if (!this.subscribed) return;
    this.subscribed = false;
    await writeFile(
      this.output,
      JSON.stringify({
        journey: test.info().testId,
        purpose: this.purpose,
        container: this.binding.id,
        events: this.events,
      }),
      { mode: 0o600, flag: 'wx' },
    );
  }

  async subscription(client: string, topic: string) {
    await expect
      .poll(
        async () => {
          const entries = await this.logs();
          return entries.some((line) => line.endsWith(` ${client} 1 ${topic}`));
        },
        { timeout: 15_000 },
      )
      .toBe(true);
  }

  async telemetry(freshness: 'current' | 'stale') {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline && this.samples.length < 256) {
      const [event] = await this.read(1, deadline - Date.now());
      if (!event || event.topic !== TELEMETRY)
        throw new Error('Foreign telemetry');
      const data = JSON.parse(event.payload) as Record<
        string,
        { ts: number; values: Record<string, NorthwardSample> }[]
      >;
      for (const group of Object.values(data).flat()) {
        const sample = group.values['steady-value'];
        if (!sample) continue;
        if (this.samples.length >= 256)
          throw new Error('MQTT sample budget exceeded');
        this.samples.push({ sample, ts: group.ts });
        if (sample.freshness === freshness) {
          return { sample, ts: group.ts };
        }
      }
    }
    throw new Error(`No ${freshness} MQTT readback`);
  }

  async tlsRejections() {
    const logs = await this.logs();
    return logs.filter((line) =>
      /alert (?:unknown ca|bad certificate|certificate unknown)/i.test(line),
    ).length;
  }

  private async logs() {
    const result = await docker(['logs', this.binding.id]);
    return `${result.stdout}\n${result.stderr}`.split('\n');
  }

  private async publish(id: number, topic: string, body: unknown) {
    if (!this.subscribed) throw new Error('Unregistered MQTT requester');
    await docker([
      'exec',
      this.binding.id,
      'mosquitto_pub',
      ...OPTIONS,
      '-i',
      `ng-request-${id}`,
      '-t',
      topic,
      '-m',
      JSON.stringify(body),
    ]);
  }

  private async read(count: 1 | 2, timeout = 15_000) {
    if (!this.subscribed || this.events.length + count > 256 || timeout <= 0)
      throw new Error('MQTT observation bound exceeded');
    const { stream } = this.binding;
    const cursor = this.events.length;
    const messages: Event[] = [];
    await expect
      .poll(
        async () => {
          const info = await stat(stream);
          if (!info.isFile() || info.size > 20 * 1024 * 1024)
            throw new Error('Unexpected subscription stream');
          const output = await readFile(stream, 'utf8');
          const lines = output.split('\n').slice(0, -1);
          if (lines.length < cursor + count) return false;
          for (const line of lines.slice(cursor, cursor + count)) {
            messages.push(JSON.parse(line) as Event);
          }
          return true;
        },
        { timeout, intervals: [40, 100, 250] },
      )
      .toBe(true);
    expect(messages).toHaveLength(count);
    for (const item of messages) {
      expect(item.qos).toBe(1);
      expect(item.retain).toBe(0);
      expect(item.mid).toBeGreaterThan(0);
      expect(Buffer.byteLength(item.payload)).toBe(item.payloadlen);
      expect(item.payloadlen).toBeLessThanOrEqual(65_536);
      this.events.push(item);
    }
    return messages;
  }
}
