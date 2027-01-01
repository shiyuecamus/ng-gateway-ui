import type { APIRequestContext, TestInfo } from '@playwright/test';

import type { MonitorSample } from '@vben/types/generated/ws-monitor-view';

import type { Gateway } from './gateway';
import type { NorthwardSample } from './mosquitto';

import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

import { expect, test } from '@playwright/test';

import { api, installNativeArtifact } from './gateway';
import { probeReference } from './reference-peer';

/** Runtime and aggregate meters taken on the same disposable installation.
 * Keep this independent of response compression when diagnosing a refused stream. */
async function lifecycle(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
) {
  const response = await request.get(`${gateway.origin}/api/system/lifecycle`, {
    headers: {
      'X-Gateway-Contract': 'boot',
      'Accept-Encoding': 'identity',
      Authorization: `Bearer ${token}`,
      Origin: gateway.origin,
    },
  });
  expect(response.status()).toBe(200);
  const { data } = await response.json();
  return {
    aggregate: data.managed_bytes_used,
    aggregateLimit: data.managed_bytes_limit,
    runtime: data.runtime_bytes_used,
    runtimeLimit: data.runtime_bytes_limit,
  };
}

async function admittedPlugins(
  request: APIRequestContext,
  gateway: Gateway,
  token: string,
  stage: Broker,
) {
  const before = await lifecycle(request, gateway, token);
  try {
    return await api(request, gateway, token, 'GET', '/plugin/list');
  } catch (error) {
    const responses = [];
    for (const coding of ['identity', 'gzip', 'br']) {
      try {
        const response = await request.get(
          `${gateway.origin}/api/plugin/list`,
          {
            headers: {
              'X-Gateway-Contract': 'boot',
              'Accept-Encoding': coding,
              Authorization: `Bearer ${token}`,
              Origin: gateway.origin,
            },
          },
        );
        const bytes = await response.body();
        responses.push({
          coding,
          code: response.status(),
          bytes: bytes.length,
        });
      } catch (error_) {
        responses.push({
          coding,
          error: error_ instanceof Error ? error_.name : 'request failed',
        });
      }
    }
    const after = await lifecycle(request, gateway, token);
    throw new Error(
      JSON.stringify({
        stage,
        before,
        responses,
        after,
        failure:
          error instanceof Error
            ? error.message.split('\n')[0]
            : 'request failed',
      }),
    );
  }
}

type Broker = 'kafka' | 'pulsar';
type Format = 'envelope_json' | 'kv' | 'mapped_json' | 'timeseries_rows';
type Sample = NorthwardSample & { ts_ms?: number };

interface RecordEvidence {
  acknowledgedMessageId?: string;
  body: unknown;
  headers?: [string, string][];
  messageId?: string;
  offset?: number;
  partition?: number;
  payloadSha256?: string;
  brokerTimeMs: number;
  key: string;
  observedAtMs: number;
  properties: Record<string, string>;
  publishTimeMs?: number;
  timestampType?: number;
  topic: string;
}

interface ProbeEvidence {
  broker: Broker;
  clientVersion: string;
  expectedTopics: string[];
  matchedTopics: string[];
  records: RecordEvidence[];
}

function clientVersion(broker: Broker) {
  const name = broker === 'kafka' ? 'kafka-python' : 'pulsar-client';
  const pins = readFileSync(
    resolve(import.meta.dirname, 'fixtures/broker-time-requirements.txt'),
    'utf8',
  )
    .split(/\r?\n/)
    .filter((pin) => pin.startsWith(`${name}==`));
  if (pins.length !== 1 || !pins[0])
    throw new Error(`Ambiguous client pin for ${broker}`);
  return pins[0].slice(name.length + 2);
}

function validateTransport(
  evidence: ProbeEvidence,
  broker: Broker,
  expected: string[],
) {
  expect(evidence.broker).toBe(broker);
  expect(evidence.clientVersion).toBe(clientVersion(broker));
  expect(expected).toHaveLength(4);
  expect(evidence.expectedTopics).toEqual(expected.toSorted());
  expect(evidence.matchedTopics).toEqual(expected.toSorted());
  expect(evidence.records.length).toBeGreaterThan(0);
  expect(evidence.records.length).toBeLessThanOrEqual(512);
  const seen = new Set<string>();
  for (const record of evidence.records) {
    expect(expected).toContain(record.topic);
    expect(record.key).toBe(record.properties.device_id);
    expect(record.properties.ts_origin).toBe('batch');
    expect(record.brokerTimeMs).toBe(Number(record.properties.ts_ms));
    expect(record.brokerTimeMs).toBeGreaterThan(0);
    if (broker === 'kafka') {
      if (
        !record.headers ||
        !Number.isSafeInteger(record.partition) ||
        !Number.isSafeInteger(record.offset)
      )
        throw new Error('Missing Kafka transport identity');
      expect(record.partition).toBeGreaterThanOrEqual(0);
      expect(record.offset).toBeGreaterThanOrEqual(0);
      expect(record.timestampType).toBe(0);
      expect(record.headers).toHaveLength(
        Object.keys(record.properties).length,
      );
      expect(Object.fromEntries(record.headers)).toEqual(record.properties);
    } else {
      expect(record.messageId).toBeTruthy();
      expect(record.acknowledgedMessageId).toBe(record.messageId);
      expect(record.publishTimeMs).toBeGreaterThan(0);
    }
    const identity = JSON.stringify([
      record.topic,
      record.partition,
      record.offset,
      record.messageId,
    ]);
    if (seen.has(identity))
      throw new Error('Duplicate broker transport identity');
    seen.add(identity);
  }
}

/** Real transport peers remain opt-in and reject incomplete fixture configuration. */
export class BrokerTimePeers {
  private readonly phases = new Map<
    string,
    {
      exit?: number;
      image: string;
      restart?: string;
      start: string;
      stop?: string;
    }
  >();
  private readonly stopped = new Set<string>();

  private readonly topics: Record<Broker, Map<string, Format>> = {
    kafka: new Map(),
    pulsar: new Map(),
  };

  private constructor(
    private readonly python: string,
    private readonly run: string,
    private readonly owner: string,
    private readonly connections: Record<
      Broker,
      { container: string; url: string }
    >,
  ) {}

  static fromEnvironment(
    protocol: 'commissioning' | 'iec104' | 'modbus',
  ): BrokerTimePeers | undefined {
    const topic = {
      commissioning: process.env.NG_COMMISSIONING_TOPIC_ID,
      modbus: process.env.NG_TIME_MODBUS_TOPIC_ID,
      iec104: process.env.NG_TIME_IEC104_TOPIC_ID,
    }[protocol];
    const settings = [
      process.env.NG_TIME_BROKER_PYTHON,
      process.env.NG_TIME_KAFKA_BOOTSTRAP,
      process.env.NG_TIME_KAFKA_CONTAINER,
      process.env.NG_TIME_PULSAR_URL,
      process.env.NG_TIME_PULSAR_CONTAINER,
      topic,
      process.env.NG_TIME_BROKER_OWNER,
    ];
    if (settings.every((value) => !value)) return;
    const [python, kafka, kafkaContainer, pulsar, pulsarContainer, run, owner] =
      settings;
    if (
      !python ||
      !kafka ||
      !kafkaContainer ||
      !pulsar ||
      !pulsarContainer ||
      !run ||
      !owner ||
      !/^[0-9a-f]{32}$/.test(run) ||
      !/^[0-9a-f]{32}$/.test(owner) ||
      !/^127\.0\.0\.1:\d{1,5}$/.test(kafka) ||
      !/^pulsar:\/\/127\.0\.0\.1:\d{1,5}$/.test(pulsar) ||
      ![kafkaContainer, pulsarContainer].every((id) =>
        /^[a-f0-9]{64}$/.test(id),
      ) ||
      kafkaContainer === pulsarContainer
    )
      throw new Error('Missing or invalid isolated broker bindings');
    return new BrokerTimePeers(python, run, owner, {
      kafka: { url: kafka, container: kafkaContainer },
      pulsar: { url: pulsar, container: pulsarContainer },
    });
  }

  /** Compare independent bytes and physical coordinates for the exact committed windows. */
  async commissioned(
    after: number,
    outputs: {
      payload_sha256: string;
      position: {
        message_id?: { entry: string; ledger: string };
        offset?: string;
        partition?: number;
      };
      state: string;
      topic: string;
    }[],
  ) {
    for (const broker of ['kafka', 'pulsar'] as const) {
      const topics = this.topics[broker];
      const result = await probeReference(
        broker,
        this.python,
        resolve(import.meta.dirname, 'fixtures/broker_time_probe.py'),
        [
          broker,
          this.connections[broker].url,
          'current',
          ...topics.keys(),
          '--commissioning-after-ms',
          String(after),
        ],
      );
      const evidence = JSON.parse(result.stdout) as ProbeEvidence;
      validateTransport(evidence, broker, [...topics.keys()]);
      for (const [topic, format] of topics) {
        const output = outputs.find((entry) => entry.topic === topic);
        if (!output) throw new Error(`Missing confirmed output for ${topic}`);
        const candidates = evidence.records.filter(
          (r) => r.topic === topic && r.payloadSha256 === output.payload_sha256,
        );
        expect(
          candidates,
          `No unique original record for ${topic}`,
        ).toHaveLength(1);
        const original = candidates[0];
        if (!original) throw new Error('Missing record');
        if (broker === 'kafka') {
          expect(String(original.offset)).toBe(output.position.offset);
          expect(original.partition).toBe(output.position.partition);
        } else {
          const id = output.position.message_id;
          if (!id) throw new Error('Missing broker-assigned message ID');
          expect(original.messageId).toContain(`${id.ledger},${id.entry},`);
        }
        expect(
          canonicalSamples(original.body).some(
            (s) => s.value === 29 && s.freshness === 'current',
          ),
        ).toBe(true);
        if (format === 'mapped_json') {
          expect(output.state).toBe('canonical_only_mapping_unverified');
          expect(original.body).toMatchObject({
            mapped: { sourceTime: '1999-01-01T00:00:00Z' },
          });
        } else {
          expect(output.state).toBe('encoded_sample');
        }
      }
    }
  }

  /** Every codec is exercised through an actual separately installed native app. */
  async install(
    request: APIRequestContext,
    gateway: Gateway,
    token: string,
    deviceId: number,
  ) {
    const { run } = this;
    for (const broker of ['kafka', 'pulsar'] as const) {
      await installNativeArtifact(
        request,
        gateway,
        token,
        'plugin',
        `ng_plugin_${broker}`,
      );
      const plugins = await admittedPlugins(request, gateway, token, broker);
      const plugin = plugins.find(
        (item: { pluginType: string }) => item.pluginType === broker,
      );
      expect(plugin).toBeTruthy();
      for (const format of [
        'envelope_json',
        'kv',
        'timeseries_rows',
        'mapped_json',
      ] as const) {
        const name = `time-${broker}-${format}`;
        const topic = `${broker === 'pulsar' ? 'persistent://public/default/' : ''}ng-time-${run}-${format}`;
        this.topics[broker].set(topic, format);
        await api(request, gateway, token, 'POST', '/northward-app', {
          pluginId: plugin.id,
          name,
          description: 'Independent real broker timestamp evidence',
          config: {
            connection:
              broker === 'kafka'
                ? { bootstrapServers: this.connections.kafka.url }
                : { serviceUrl: this.connections.pulsar.url },
            uplink: {
              // Bound recovery across a real JVM broker restart on a loaded test host.
              ...(broker === 'pulsar'
                ? { producer: { closeTimeoutMs: 60_000 } }
                : {}),
              deviceConnected: {
                enabled: true,
                topic: `${topic}-lifecycle`,
                key: '{{device_id}}',
              },
              deviceDisconnected: {
                enabled: true,
                topic: `${topic}-lifecycle`,
                key: '{{device_id}}',
              },
              attributes: {
                enabled: true,
                topic: `${topic}-attributes`,
                key: '{{device_id}}',
              },
              telemetry: {
                enabled: true,
                topic,
                key: '{{device_id}}',
                payload:
                  format === 'mapped_json'
                    ? {
                        mode: format,
                        config: {
                          sourceTime: "'1999-01-01T00:00:00Z'",
                          batchTime: 'ts_ms',
                        },
                      }
                    : { mode: format, includeMeta: true },
              },
            },
            downlink: { enabled: false },
          },
          retryPolicy: {},
          queuePolicy: {
            latestCapacity: 10_000,
            latestMaxBytes: 32 * 1024 * 1024,
            deliveryMaxInFlight: 16,
            deliveryMaxPayloadBytes: 256 * 1024,
            deliveryTimeoutMs: 30_000,
            deliveryRetryMs: 1000,
          },
        });
        const apps = await api(
          request,
          gateway,
          token,
          'GET',
          '/northward-app/list',
        );
        const app = apps.find((item: { name: string }) => item.name === name);
        expect(app).toBeTruthy();
        await api(request, gateway, token, 'POST', '/northward-sub', {
          app_id: app.id,
          all_devices: false,
          device_ids: [deviceId],
          priority: 0,
        });
      }
    }
  }

  /** Only explicitly labelled, owned timestamp fixtures may be stopped. */
  async interrupt() {
    for (const { container } of Object.values(this.connections)) {
      const inspected = await this.inspect(container);
      expect(inspected.State.Running).toBe(true);
      this.phases.set(container, {
        image: inspected.Image,
        start: inspected.State.StartedAt,
      });
    }
    for (const { container } of Object.values(this.connections)) {
      this.stopped.add(container);
      await promisify(execFile)('docker', ['stop', '--time', '20', container], {
        timeout: 30_000,
      });
      const stopped = await this.inspect(container);
      const phase = this.phases.get(container);
      if (!phase) throw new Error('No original broker');
      expect(stopped.Image).toBe(phase.image);
      expect(stopped.State.StartedAt).toBe(phase.start);
      expect(stopped.State.Running).toBe(false);
      expect(stopped.State.OOMKilled).toBe(false);
      expect([0, 143]).toContain(stopped.State.ExitCode);
      phase.stop = stopped.State.FinishedAt;
      phase.exit = stopped.State.ExitCode;
    }
  }

  /** Capture broker metadata and canonical sample bodies through independent clients. */
  async observe(
    freshness: 'current' | 'stale',
    oracle: MonitorSample,
    testInfo: TestInfo,
    resumedAt?: number,
  ) {
    if (freshness === 'stale') {
      const directory = process.env.NG_GATEWAY_TIME_RECOVERY;
      if (!directory || !resumedAt)
        throw new Error('Missing broker recovery destination');
      await writeFile(
        resolve(directory, `${this.run}.json`),
        JSON.stringify({
          journey: test.info().testId,
          run: this.run,
          owner: this.owner,
          resumedAt,
          stateChangedAt: oracle.state_changed_at,
          phases: Object.fromEntries(this.phases),
        }),
        { flag: 'wx', mode: 0o600 },
      );
    }
    for (const broker of ['kafka', 'pulsar'] as const) {
      const result = await probeReference(
        broker,
        this.python,
        resolve(import.meta.dirname, 'fixtures/broker_time_probe.py'),
        [
          broker,
          this.connections[broker].url,
          freshness,
          ...this.topics[broker].keys(),
        ],
      ).catch(async (error: Error & { stderr?: string; stdout?: string }) => {
        await writeFile(
          testInfo.outputPath(`northward-${broker}-${freshness}-failure.json`),
          JSON.stringify(
            {
              message: error.message,
              stdout: error.stdout,
              stderr: error.stderr,
            },
            null,
            2,
          ),
        );
        throw error;
      });
      await writeFile(
        testInfo.outputPath(`northward-${broker}-${freshness}-consumer.stdout`),
        result.stdout,
      );
      await writeFile(
        testInfo.outputPath(`northward-${broker}-${freshness}-client.log`),
        result.stderr,
      );
      const evidence = JSON.parse(result.stdout) as ProbeEvidence;
      await writeFile(
        testInfo.outputPath(`northward-${broker}-${freshness}.json`),
        JSON.stringify(evidence, null, 2),
      );
      validateTransport(evidence, broker, [...this.topics[broker].keys()]);
      for (const [topic, format] of this.topics[broker]) {
        const record = evidence.records.find(
          (entry) =>
            entry.topic === topic &&
            canonicalSamples(entry.body).some(
              (sample) => sample.freshness === freshness,
            ),
        );
        if (!record)
          throw new Error(`No ${freshness} transport record for ${topic}`);
        const samples = canonicalSamples(record.body);
        expect(samples).toHaveLength(1);
        const sample = samples[0];
        if (!sample?.dataTime || !sample.receivedTime)
          throw new Error('Broker lost the complete observed sample');
        expect(sample.sourceTime).toBe(oracle.source_time);
        expect(sample.sourceTimeStatus).toBe(oracle.source_time_status);
        expect(sample.value).toBe(oracle.value);
        expect(sample.stateChangedAt).toBe(oracle.state_changed_at);
        const observedOrigin = sample.sourceTime ? 'source' : 'gatewayReceived';
        expect(sample.dataTime).toEqual({
          time:
            freshness === 'stale'
              ? sample.stateChangedAt
              : (sample.sourceTime ?? sample.receivedTime),
          origin:
            freshness === 'stale' ? 'gatewayStateChanged' : observedOrigin,
          fallback:
            freshness === 'stale' || sample.sourceTime
              ? null
              : { kind: 'unavailable', status: 'notProvided' },
        });
        if (sample.sourceTime && freshness === 'current')
          expect(record.brokerTimeMs).toBeGreaterThan(
            Date.parse(sample.sourceTime),
          );
        if (format === 'timeseries_rows')
          expect(sample.ts_ms).toBe(Date.parse(sample.dataTime.time));
        if (format === 'mapped_json')
          expect(record.body).toMatchObject({
            mapped: { sourceTime: '1999-01-01T00:00:00Z' },
            sampleContract: 'boot',
          });
        if (freshness === 'stale') {
          expect(sample.dataTime).toEqual(oracle.data_time);
          expect(sample.protocolTime).toEqual(oracle.protocol_time);
          expect(sample.receivedTime).toEqual(oracle.received_time);
          expect(sample.updateKind).toEqual(oracle.update_kind);
          const { raw, test, validity } = oracle.source_quality;
          const wireBits = (bits: typeof raw) =>
            bits === null
              ? null
              : {
                  bitLen: bits.bit_len,
                  bytes: bits.bytes,
                  protocol: bits.protocol,
                };
          expect(sample.sourceQuality).toEqual({
            raw: wireBits(raw),
            test,
            validity,
          });
          const clock = oracle.time_quality;
          expect(sample.timeQuality).toEqual(
            clock === null
              ? null
              : {
                  accuracy: clock.accuracy,
                  clockFailure: clock.clock_failure,
                  clockNotSynchronized: clock.clock_not_synchronized,
                  leapSecondsKnown: clock.leap_seconds_known,
                  raw: wireBits(clock.raw),
                  substituted: clock.substituted,
                  summerTime: clock.summer_time,
                  validity: clock.validity,
                },
          );
          if (resumedAt === undefined)
            throw new Error('Missing broker recovery boundary');
          expect(Date.parse(sample.stateChangedAt)).toBeLessThan(resumedAt);
          expect(record.observedAtMs).toBeGreaterThanOrEqual(resumedAt);
        }
      }
    }
  }

  /** Preserve broker storage across restart and confirm protocol readiness. */
  async resume() {
    if (this.stopped.size === 0) return;
    for (const id of this.stopped) await this.inspect(id);
    await promisify(execFile)('docker', ['start', ...this.stopped], {
      timeout: 15_000,
    });
    for (const container of this.stopped) {
      await expect
        .poll(
          async () => {
            const result = await promisify(execFile)('docker', [
              'inspect',
              '--format',
              '{{.State.Health.Status}}',
              container,
            ]);
            return result.stdout.trim();
          },
          { timeout: 90_000, intervals: [1000, 2000] },
        )
        .toBe('healthy');
      const resumed = await this.inspect(container);
      const phase = this.phases.get(container);
      if (!phase) throw new Error('Missing broker startup phase');
      expect(resumed.Image).toBe(phase.image);
      expect(resumed.State.Running).toBe(true);
      expect(resumed.State.StartedAt).not.toBe(phase.start);
      phase.restart = resumed.State.StartedAt;
      this.stopped.delete(container);
    }
  }

  private async inspect(container: string) {
    const result = await promisify(execFile)('docker', ['inspect', container], {
      timeout: 15_000,
    });
    const [inspected] = JSON.parse(result.stdout);
    expect(inspected.Id).toBe(container);
    expect(inspected.Config.Labels['io.ng-gateway.time-fixture']).toBe(
      'timestamp-semantics',
    );
    expect(inspected.Config.Labels['io.ng-gateway.owner']).toBe(this.owner);
    return inspected;
  }
}

/** Recursively locate the complete sample in any supported codec. */
function canonicalSamples(body: unknown): Sample[] {
  if (Array.isArray(body))
    return body.flatMap((child) => canonicalSamples(child));
  if (!body || typeof body !== 'object') return [];
  if ('pointId' in body && 'sourceTimeStatus' in body) return [body as Sample];
  return Object.values(body).flatMap((child) => canonicalSamples(child));
}
