import type { MonitorPointEntry, WsMonitorView } from '@vben/types';

import { effectScope, nextTick, reactive } from 'vue';

import { useAccessStore } from '@vben/stores';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMonitorWs } from '#/shared/composables/use-monitor-ws';

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  access: { accessToken: 'fixture' },
}));
vi.mock('#/api/request', () => ({ requestClient: { post: mocks.post } }));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('@vben/hooks', () => ({
  useAppConfig: () => ({ apiURL: 'http://gateway.test/api' }),
}));
vi.mock('@vben/stores', () => {
  const store = reactive(mocks.access);
  return { useAccessStore: () => store };
});

class MockSocket extends EventTarget {
  static instances: MockSocket[] = [];
  static readonly OPEN = 1;
  closeCalls: Array<{ code?: number; reason?: string }> = [];
  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  constructor(
    readonly url: string,
    readonly protocols: string[],
  ) {
    super();
    MockSocket.instances.push(this);
  }
  close(code?: number, reason?: string) {
    this.closeCalls.push({ code, reason });
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  receive(value: unknown) {
    this.dispatchEvent(
      new MessageEvent('message', { data: JSON.stringify(value) }),
    );
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
}

function makeSample(
  pointId: number,
  pointKey: string,
  value: number,
): MonitorPointEntry {
  return {
    point_id: pointId,
    point_key: pointKey,
    value,
    value_type: 5,
    source_quality: { validity: 'good', raw: null, test: false },
    freshness: 'current',
    source_time: '2026-12-09T00:00:00Z',
    source_time_status: 'provided',
    time_quality: null,
    protocol_time: null,
    received_time: '2026-12-09T00:00:00Z',
    state_changed_at: '2026-12-09T00:00:00Z',
    data_time: {
      time: '2026-12-09T00:00:00Z',
      origin: 'source',
      fallback: null,
    },
    origin: {
      source_id: null,
      config_epoch: '1',
      session_epoch: '1',
      source_epoch: null,
    },
    update_kind: 'observation',
  };
}

function latestSocket(): MockSocket {
  const sock = MockSocket.instances.at(-1);
  if (!sock) throw new Error('missing socket');
  return sock;
}

function lastSubscribeRequestId(socket: MockSocket): string {
  const sub = socket.sent
    .toReversed()
    .find((frame) => frame.type === 'subscribe');
  if (!sub || typeof sub.request_id !== 'string') {
    throw new Error('missing subscribe frame');
  }
  return sub.request_id;
}

async function settle() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

const scopes: Array<ReturnType<typeof effectScope>> = [];

function createMonitor() {
  const scope = effectScope();
  scopes.push(scope);
  const api = scope.run(() => useMonitorWs());
  if (!api) throw new Error('missing effect scope');
  return api;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', MockSocket);
  MockSocket.instances = [];
  useAccessStore().accessToken = 'fixture';
  mocks.post.mockReset().mockResolvedValue({
    protocol: 'ng-gateway-boot',
    ticket_protocol: 'ng-ticket.monitor',
    expires_in_ms: '30000',
  });
});

afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useMonitorWs P06.19-20 atomic delta and recovery semantics', () => {
  it('applies initial snapshot v10, merges multi-version delta v10->v12 (A+B), ignores stale subscriptions, and ACKs only after apply', async () => {
    const api = createMonitor();
    api.connect();
    await settle();
    const sock = latestSocket();
    sock.open();
    api.subscribe([101], 1);
    const reqId = lastSubscribeRequestId(sock);

    // 1. Initial Snapshot at (gen=1, version=10)
    const snapV10: WsMonitorView = {
      type: 'snapshot',
      request_id: reqId,
      activation_generation: '1',
      version: '10',
      meta: { id: 101, channel_id: 1, device_name: 'meter-101' },
      telemetry: {
        A: makeSample(1, 'A', 10),
        B: makeSample(2, 'B', 20),
        C: makeSample(3, 'C', 30),
      },
      attributes: { client: {}, shared: {}, server: {} },
      last_update: '2026-12-09T00:00:10Z',
    };
    sock.receive({ type: 'batch', sequence: '1', messages: [snapV10] });
    await settle();

    expect(api.baselineAccepted.value).toBe(true);
    expect(api.snapshots.value.get(101)?.version).toBe('10');
    expect(api.snapshots.value.get(101)?.telemetry.A?.value).toBe(10);
    expect(api.snapshots.value.get(101)?.telemetry.B?.value).toBe(20);
    expect(api.snapshots.value.get(101)?.telemetry.C?.value).toBe(30);
    expect(sock.sent.filter((m) => m.type === 'ack')).toEqual([
      { type: 'ack', sequence: '1' },
    ]);

    // 2. Stale subscription frame + Multi-version Delta (v10 -> v12 updating A at v11 and B at v12)
    const staleFrame: WsMonitorView = {
      type: 'snapshot',
      request_id: 'old-superseded-request',
      activation_generation: '1',
      version: '999',
      meta: { id: 101, channel_id: 1, device_name: 'stale-meter' },
      telemetry: { A: makeSample(1, 'A', -999) },
      attributes: { client: {}, shared: {}, server: {} },
      last_update: '2026-12-09T00:00:01Z',
    };
    const deltaV10ToV12: WsMonitorView = {
      type: 'delta',
      request_id: reqId,
      activation_generation: '1',
      base_version: '10',
      version: '12',
      meta: { id: 101, channel_id: 1, device_name: 'meter-101' },
      telemetry_upserts: {
        A: makeSample(1, 'A', 111),
        B: makeSample(2, 'B', 222),
      },
      attributes_upserts: { client: {}, shared: {}, server: {} },
      removed_telemetry: [],
      removed_attributes: { client: [], shared: [], server: [] },
      last_update: '2026-12-09T00:00:12Z',
    };
    sock.receive({
      type: 'batch',
      sequence: '2',
      messages: [staleFrame, deltaV10ToV12],
    });
    await settle();

    expect(api.snapshots.value.get(101)?.version).toBe('12');
    expect(api.snapshots.value.get(101)?.deviceName).toBe('meter-101');
    expect(api.snapshots.value.get(101)?.telemetry.A?.value).toBe(111);
    expect(api.snapshots.value.get(101)?.telemetry.B?.value).toBe(222);
    expect(api.snapshots.value.get(101)?.telemetry.C?.value).toBe(30);
    expect(sock.sent.filter((m) => m.type === 'ack')).toEqual([
      { type: 'ack', sequence: '1' },
      { type: 'ack', sequence: '2' },
    ]);
  });

  it.each([undefined, { id: 102, channel_id: 1, device_name: 'wrong' }])(
    'rejects current subscription with invalid device metadata before ACK',
    async (meta) => {
      const api = createMonitor();
      api.connect();
      await settle();
      const sock = latestSocket();
      sock.open();
      api.subscribe([101], 1);
      sock.receive({
        type: 'batch',
        sequence: '1',
        messages: [
          { type: 'snapshot', request_id: lastSubscribeRequestId(sock), meta },
        ],
      });
      await settle();
      expect(api.snapshots.value.size).toBe(0);
      expect(api.baselineAccepted.value).toBe(false);
      expect(sock.sent.filter((m) => m.type === 'ack')).toEqual([]);
      expect(sock.closeCalls.at(-1)?.code).toBe(4008);
    },
  );

  it('rejects partial-batch failure atomically without mutating prior view or ACKing, and recovers via snapshot', async () => {
    const api = createMonitor();
    api.connect();
    await settle();
    const sock1 = latestSocket();
    sock1.open();
    api.subscribe([101], 1);
    const req1 = lastSubscribeRequestId(sock1);

    sock1.receive({
      type: 'batch',
      sequence: '1',
      messages: [
        {
          type: 'snapshot',
          request_id: req1,
          activation_generation: '1',
          version: '10',
          meta: { id: 101, channel_id: 1, device_name: 'meter-101' },
          telemetry: { A: makeSample(1, 'A', 10) },
          attributes: { client: {}, shared: {}, server: {} },
          last_update: '2026-12-09T00:00:10Z',
        },
      ],
    });
    await settle();
    expect(api.snapshots.value.get(101)?.telemetry.A?.value).toBe(10);

    // Batch #2 has valid item 1 (v10->v11) followed by malformed/gapped item 2 (v15->v16)!
    sock1.receive({
      type: 'batch',
      sequence: '2',
      messages: [
        {
          type: 'delta',
          request_id: req1,
          activation_generation: '1',
          base_version: '10',
          version: '11',
          meta: { id: 101, channel_id: 1, device_name: 'meter-101' },
          telemetry_upserts: { A: makeSample(1, 'A', 999) },
          attributes_upserts: { client: {}, shared: {}, server: {} },
          removed_telemetry: [],
          removed_attributes: { client: [], shared: [], server: [] },
          last_update: '2026-12-09T00:00:11Z',
        },
        {
          type: 'delta',
          request_id: req1,
          activation_generation: '1',
          base_version: '15',
          version: '16',
          meta: { id: 101, channel_id: 1, device_name: 'meter-101' },
          telemetry_upserts: { A: makeSample(1, 'A', 1600) },
          attributes_upserts: { client: {}, shared: {}, server: {} },
          removed_telemetry: [],
          removed_attributes: { client: [], shared: [], server: [] },
          last_update: '2026-12-09T00:00:16Z',
        },
      ],
    });
    await settle();

    // Prior accepted view (v10, A=10) MUST be preserved atomically — item 1 MUST NOT leak!
    expect(api.snapshots.value.get(101)?.version).toBe('10');
    expect(api.snapshots.value.get(101)?.telemetry.A?.value).toBe(10);
    // Batch #2 MUST NOT be ACKed!
    expect(sock1.sent.filter((m) => m.type === 'ack')).toEqual([
      { type: 'ack', sequence: '1' },
    ]);
    expect(api.lastError.value?.code).toBe('snapshot_required');
    expect(sock1.closeCalls.at(-1)).toEqual({
      code: 4008,
      reason: 'snapshot_required',
    });

    // Reconnect triggers fresh subscribe and recovers via full Snapshot(v16).
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    const sock2 = latestSocket();
    expect(sock2).not.toBe(sock1);
    sock2.open();
    const req2 = lastSubscribeRequestId(sock2);
    sock2.receive({
      type: 'batch',
      sequence: '1',
      messages: [
        {
          type: 'snapshot',
          request_id: req2,
          activation_generation: '1',
          version: '16',
          meta: { id: 101, channel_id: 1, device_name: 'meter-101' },
          telemetry: { A: makeSample(1, 'A', 1600) },
          attributes: { client: {}, shared: {}, server: {} },
          last_update: '2026-12-09T00:00:16Z',
        },
      ],
    });
    await settle();
    expect(api.baselineAccepted.value).toBe(true);
    expect(api.snapshots.value.get(101)?.version).toBe('16');
    expect(api.snapshots.value.get(101)?.telemetry.A?.value).toBe(1600);
    expect(sock2.sent.filter((m) => m.type === 'ack')).toEqual([
      { type: 'ack', sequence: '1' },
    ]);
  });

  it('fences stale socket open/heartbeat/error/close callbacks and stops reconnect on permission_revoked', async () => {
    const api = createMonitor();
    api.connect();
    await settle();
    const oldSock = latestSocket();
    api.disconnect();
    api.connect();
    await settle();
    const liveSock = latestSocket();
    expect(liveSock).not.toBe(oldSock);

    // Late open/error/close from oldSock MUST be completely ignored!
    oldSock.open();
    expect(oldSock.closeCalls.length).toBeGreaterThan(0);
    liveSock.open();
    oldSock.dispatchEvent(new Event('error'));
    oldSock.dispatchEvent(new Event('close'));
    await settle();
    expect(api.status.value).toBe('connected');
    expect(api.lastError.value).toBeNull();

    // Server permission_revoked error invalidates baseline and stops reconnecting.
    liveSock.receive({
      type: 'error',
      code: 'permission_revoked',
      message: 'revoked',
    });
    liveSock.close(1008, 'snapshot_required');
    await settle();
    expect(api.baselineAccepted.value).toBe(false);
    expect(api.lastError.value?.code).toBe('permission_revoked');
    const countBefore = MockSocket.instances.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(MockSocket.instances.length).toBe(countBefore);
  });
});
