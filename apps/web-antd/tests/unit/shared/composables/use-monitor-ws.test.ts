import type {
  MonitorSample,
  WsMonitorView,
} from '@vben/types/generated/ws-monitor-view';

import { effectScope, nextTick, reactive, watch } from 'vue';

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
  readonly protocol = 'ng-gateway-stream.v2';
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
): MonitorSample {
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
    protocol: 'ng-gateway-stream.v2',
    ticket_protocol: 'ng-ticket.monitor',
    expires_in_ms: '30000',
  });
});

afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const subscription = '26f456b4-85e9-4081-8f6a-b2bc2f3fc8d7';
function token(n: number) {
  return `805a2351-8b34-493a-8266-${String(n).padStart(12, '0')}`;
}
function grant(socket: MockSocket, ids = [101]) {
  const request = lastSubscribeRequestId(socket);
  socket.receive({
    type: 'subscribed',
    request_id: request,
    subscription_id: subscription,
    devices: ids.map((device_id) => ({
      device_id,
      channel_id: 1,
      activation_generation: '1',
      matched: 3,
      selected: 3,
    })),
  });
  return request;
}
async function monitor(ids = [101]) {
  const api = createMonitor();
  api.connect();
  await settle();
  const socket = latestSocket();
  socket.open();
  api.subscribe(ids, 1);
  const req = grant(socket, ids);
  return { api, socket, req };
}
function fragment(
  req: string,
  version: number,
  values: number[],
  opts: {
    base?: number;
    device?: number;
    more?: boolean;
    offset?: number;
    part?: number;
    start?: number;
    total?: number;
    transfer?: number;
  } = {},
): Extract<WsMonitorView, { type: 'fragment' }> {
  return {
    type: 'fragment',
    header: {
      request_id: req,
      subscription_id: subscription,
      transfer_id: token(opts.transfer ?? version),
      activation_generation: '1',
      version: String(version),
      meta: { id: opts.device ?? 101, channel_id: 1, device_name: 'meter-101' },
      transfer:
        opts.base === undefined
          ? { kind: 'snapshot' }
          : { kind: 'delta', base_version: String(opts.base) },
      part: opts.part ?? 0,
      offset: opts.offset ?? 0,
      totals: {
        telemetry: opts.total ?? values.length,
        client: 0,
        shared: 0,
        server: 0,
      },
      last_update: '2026-12-09T00:00:00Z',
    },
    changes: values.map((v, i) => {
      const slot = (opts.start ?? opts.offset ?? 0) + i;
      return {
        op: 'upsert',
        slot,
        scope: 'telemetry',
        sample: makeSample(slot + 1, String.fromCodePoint(65 + slot), v),
      };
    }),
    boundary: opts.more ? 'more' : 'last',
  };
}
function deliver(socket: MockSocket, n: number, ...messages: unknown[]) {
  socket.receive({ type: 'batch', sequence: String(n), messages });
  return settle();
}
function acks(socket: MockSocket) {
  return socket.sent.filter((item) => item.type === 'ack');
}
function receipt(n: number, transfer: number, state = 'applied', part = 0) {
  return {
    type: 'ack',
    sequence: String(n),
    receipts: [{ transfer_id: token(transfer), part, state }],
  };
}
function values(api: ReturnType<typeof createMonitor>) {
  const page = api.snapshots.value.get(101)?.pages.get(0);
  return [0, 1, 2].map((slot) => page?.get(slot)?.sample.value);
}

describe('useMonitorWs atomic fragment and recovery semantics', () => {
  it('retires a delayed final fragment without closing the only device socket', async () => {
    const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
    try {
      const { api, socket, req } = await monitor();
      await deliver(
        socket,
        1,
        fragment(req, 1, [10], { more: true, total: 2 }),
      );
      timer.mockReturnValue(30_002);
      await deliver(
        socket,
        2,
        fragment(req, 1, [11], { part: 1, offset: 1, total: 2 }),
      );
      expect(acks(socket)).toEqual([receipt(1, 1, 'staged')]);
      expect(socket.sent.at(-1)?.type).toBe('unsubscribe');
      expect(api.status.value).toBe('connected');
      expect(api.lastError.value?.code).toBe('stream_transfer_expired');
      api.subscribe(101, 1);
      const next = grant(socket);
      expect(next).not.toBe(req);
      await deliver(socket, 3, fragment(next, 2, [20]));
      expect(acks(socket).at(-1)).toEqual(receipt(3, 2));
      expect(socket.closeCalls).toHaveLength(0);
    } finally {
      timer.mockRestore();
    }
  });

  it('distinguishes an applied empty selection from actual first observations', async () => {
    const { req, socket, api } = await monitor();
    await deliver(socket, 1, fragment(req, 0, []));
    expect(api.baselineAccepted.value).toBe(true);
    expect(api.awaitingSamples.value).toBe(3);
    const initial = fragment(req, 1, [1, 2, 3]);
    const missing = initial.changes[1];
    if (missing?.op !== 'upsert') throw new Error('missing sample');
    missing.sample.value = null;
    missing.sample.value_type = null;
    missing.sample.source_quality.validity = 'invalid';
    await deliver(socket, 2, initial);
    expect(acks(socket)).toHaveLength(2);
    expect(api.awaitingSamples.value).toBe(0);
    await deliver(socket, 3, fragment(req, 2, [9], { start: 1, base: 1 }));
    expect(acks(socket)).toHaveLength(3);
    expect(api.awaitingSamples.value).toBe(0);
  });
  it.each(['type', 'reuse', 'null then type', 'same type'])(
    'fences transfer history and the first non-null type across %s',
    async (mode) => {
      const { req, socket } = await monitor();
      await deliver(socket, 1, fragment(req, 1, [7]));
      const middle = fragment(req, 2, [8]);
      const point = middle.changes[0];
      if (point?.op !== 'upsert') throw new Error('missing sample');
      if (mode.includes(' ')) {
        point.sample.value = null;
        point.sample.value_type = null;
        point.sample.source_quality.validity = 'invalid';
      }
      await deliver(socket, 2, middle);
      expect(acks(socket)).toHaveLength(2);
      const last = fragment(req, 3, [9], {
        transfer: mode === 'reuse' ? 1 : 3,
      });
      const end = last.changes[0];
      if (end?.op !== 'upsert') throw new Error('missing sample');
      if (mode === 'type' || mode === 'null then type')
        end.sample.value_type = 4;
      await deliver(socket, 3, last);
      expect(acks(socket)).toHaveLength(mode === 'same type' ? 3 : 2);
    },
  );

  it.each(['idle', 'total'])(
    'expires one device locally on %s without invalidating its neighbor',
    async (which) => {
      const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
      try {
        const { api, socket } = await monitor([101, 102]);
        api.subscribe([101, 102], 1);
        const req = lastSubscribeRequestId(socket);
        socket.receive({
          type: 'subscribed',
          request_id: req,
          subscription_id: subscription,
          devices: [101, 102].map((device_id) => ({
            device_id,
            channel_id: 1,
            activation_generation: '1',
            matched: 10,
            selected: 10,
          })),
        });
        await deliver(
          socket,
          1,
          fragment(req, 1, [1]),
          fragment(req, 1, [2], { device: 102, transfer: 2 }),
        );
        const incoming = fragment(req, 2, [3], {
          transfer: 3,
          total: which === 'idle' ? 2 : 7,
          more: true,
        });
        await deliver(socket, 2, incoming);
        if (which === 'total') {
          for (let i = 1; i <= 5; i++) {
            timer.mockReturnValue(1 + i * 23_000);
            await deliver(
              socket,
              2 + i,
              fragment(req, 2, [i], {
                offset: i,
                part: i,
                transfer: 3,
                total: 7,
                more: true,
              }),
              fragment(req, 2 + i, [i], { device: 102, transfer: 10 + i }),
            );
          }
        }
        timer.mockReturnValue(which === 'idle' ? 30_003 : 120_002);
        socket.receive({ type: 'pong', ts: Date.now() });
        await vi.advanceTimersByTimeAsync(2000);
        expect(api.status.value).toBe('connected');
        expect(api.snapshots.value.has(101)).toBe(false);
        expect(api.snapshots.value.has(102)).toBe(true);
        expect(api.lastError.value?.code).toBe('stream_transfer_expired');
        socket.receive({
          type: 'device_error',
          code: 'transfer_expired',
          device_id: 101,
          subscription_id: subscription,
          request_id: req,
          activation_generation: '1',
        });
        await deliver(
          socket,
          which === 'idle' ? 3 : 8,
          fragment(req, 10, [19], { device: 102, transfer: 19 }),
        );
        expect(api.snapshots.value.get(102)?.version).toBe('10');
        expect(socket.closeCalls).toHaveLength(0);
      } finally {
        timer.mockRestore();
      }
    },
  );

  it.each(['item_too_large', 'transfer_expired', 'transfer_limit'])(
    'retires only the affected device on %s',
    async (code) => {
      const { req, api, socket } = await monitor([101, 102]);
      await deliver(
        socket,
        1,
        fragment(req, 1, [10]),
        fragment(req, 1, [12], { device: 102, transfer: 2 }),
      );
      await deliver(
        socket,
        2,
        fragment(req, 2, [11], { more: true, total: 2, transfer: 3 }),
      );
      expect(api.catchingUp.value).toBe(true);
      socket.receive({
        type: 'device_error',
        request_id: req,
        device_id: 101,
        activation_generation: '1',
        subscription_id: subscription,
        code,
      });
      await settle();
      expect(api.catchingUp.value).toBe(false);
      expect(api.snapshots.value.has(101)).toBe(false);
      expect(api.baselineAccepted.value).toBe(false);
      await deliver(
        socket,
        3,
        fragment(req, 2, [13], { device: 102, base: 1, transfer: 4 }),
      );
      expect(api.snapshots.value.get(102)?.version).toBe('2');
      expect(api.lastError.value?.code).toBe(`stream_${code}`);
      expect(acks(socket)).toHaveLength(3);
      expect(acks(socket).at(-1)).toEqual(receipt(3, 4));
      expect(socket.closeCalls).toHaveLength(0);
      await deliver(
        socket,
        4,
        fragment(req, 2, [14], { offset: 1, part: 1, total: 2, transfer: 3 }),
      );
      expect(acks(socket)).toHaveLength(3);
    },
  );

  it('checks the actual key against the normalized page filter', async () => {
    const { api, socket } = await monitor();
    api.subscribe(101, 1, {
      kind: 'page',
      limit: 20,
      offset: 0,
      query: ' Temperature ',
    });
    const req = grant(socket);
    const good = fragment(req, 10, [1], { start: 7 });
    const entry = good.changes[0];
    if (entry?.op !== 'upsert') throw new Error('missing point');
    entry.sample.point_key = 'inlet_TEMPERATURE';
    await deliver(socket, 1, good);
    expect(acks(socket)).toEqual([receipt(1, 10)]);
    await deliver(socket, 2, fragment(req, 11, [2]));
    expect(acks(socket)).toEqual([receipt(1, 10)]);
  });

  it.each(['id', 'key', 'date', 'missing then reused'])(
    'rejects an invalid replacement snapshot with changed %s',
    async (fault) => {
      const { req, socket } = await monitor();
      await deliver(socket, 1, fragment(req, 10, [1]));
      const missing = fault === 'missing then reused';
      if (missing) await deliver(socket, 2, fragment(req, 11, []));
      const next = fragment(req, 12, [2]);
      const entry = next.changes[0];
      if (entry?.op !== 'upsert') throw new Error('missing point');
      if (fault === 'date') entry.sample.received_time = '2026-02-30T00:00:00Z';
      else if (fault === 'key') entry.sample.point_key = 'changed';
      else entry.sample.point_id = 9;
      await deliver(socket, missing ? 3 : 2, next);
      expect(acks(socket)).toHaveLength(missing ? 2 : 1);
      expect(socket.closeCalls).toHaveLength(1);
    },
  );

  it('applies v10 and v10->v12 (A+B) after Vue refresh and preserves C without mutating the prior page', async () => {
    const { api, req, socket } = await monitor();
    const sent = deliver(socket, 1, fragment(req, 10, [10, 20, 30]));
    expect(acks(socket)).toEqual([]);
    await sent;
    const prior = api.snapshots.value.get(101);
    expect(api.baselineAccepted.value).toBe(true);
    expect(prior?.version).toBe('10');
    expect(values(api)).toEqual([10, 20, 30]);
    await deliver(socket, 2, fragment(req, 12, [111, 222], { base: 10 }));
    expect(api.snapshots.value.get(101)?.version).toBe('12');
    expect(api.snapshots.value.get(101)?.deviceName).toBe('meter-101');
    expect(prior?.pages.get(0)?.get(0)?.sample.value).toBe(10);
    expect(values(api)).toEqual([111, 222, 30]);
    expect(acks(socket)).toEqual([receipt(1, 10), receipt(2, 12)]);
  });

  it.each([undefined, { id: 102, channel_id: 1, device_name: 'wrong' }])(
    'rejects current subscription with invalid device metadata before ACK',
    async (meta) => {
      const { api, req, socket } = await monitor();
      const first = fragment(req, 10, [10]);
      await deliver(socket, 1, { ...first, header: { ...first.header, meta } });
      expect(api.snapshots.value.size).toBe(0);
      expect(api.baselineAccepted.value).toBe(false);
      expect(acks(socket)).toEqual([]);
      expect(socket.closeCalls.at(-1)?.code).toBe(4008);
    },
  );

  it.each([
    [10, 9, 9, undefined],
    [9, 9, 99, undefined],
    [11, 10, 10, 11],
    [10, 12, 1, 9],
  ])(
    'refuses version %d to %d with value %d and base %s',
    async (initial, target, value, base) => {
      const { api, req, socket } = await monitor();
      await deliver(socket, 1, fragment(req, initial, [initial]));
      const prior = api.snapshots.value.get(101);
      const versions: string[] = [];
      const stop = watch(
        api.snapshots,
        (view) => {
          const state = view.get(101);
          if (state) versions.push(state.version);
        },
        { flush: 'sync' },
      );
      await deliver(
        socket,
        2,
        fragment(req, target, [value], { base, transfer: 42 }),
      );
      stop();
      expect(prior?.version).toBe(String(initial));
      expect(prior?.pages.get(0)?.get(0)?.sample.value).toBe(initial);
      expect(versions).toEqual([]);
      expect(acks(socket)).toEqual([receipt(1, initial)]);
      expect(api.baselineAccepted.value).toBe(false);
      expect(socket.closeCalls.at(-1)?.code).toBe(4008);
    },
  );

  it('keeps staged data private until the last part, then catches up from that exact baseline', async () => {
    const { api, req, socket } = await monitor();
    const first = fragment(req, 100, [1], { total: 3, more: true });
    await deliver(socket, 1, first);
    expect(acks(socket)).toEqual([receipt(1, 100, 'staged')]);
    expect(api.snapshots.value.size).toBe(0);
    await deliver(
      socket,
      2,
      fragment(req, 100, [2], { total: 3, more: true, offset: 1, part: 1 }),
    );
    expect(api.baselineAccepted.value).toBe(false);
    const terminal = fragment(req, 100, [3], { total: 3, offset: 2, part: 2 });
    await deliver(socket, 3, terminal);
    expect(values(api)).toEqual([1, 2, 3]);
    expect(api.baselineAccepted.value).toBe(true);
    await deliver(socket, 3, terminal);
    expect(acks(socket)).toEqual([
      receipt(1, 100, 'staged'),
      receipt(2, 100, 'staged', 1),
      receipt(3, 100, 'applied', 2),
      receipt(3, 100, 'applied', 2),
    ]);
    await deliver(
      socket,
      4,
      fragment(req, 106, [7], { base: 100, total: 2, more: true }),
    );
    expect(api.catchingUp.value).toBe(true);
    expect(values(api)).toEqual([1, 2, 3]);
    await deliver(
      socket,
      5,
      fragment(req, 106, [9], {
        base: 100,
        offset: 1,
        part: 1,
        total: 2,
        start: 2,
      }),
    );
    expect(api.catchingUp.value).toBe(false);
    expect(values(api)).toEqual([7, 2, 9]);
    expect(api.snapshots.value.get(101)?.version).toBe('106');
    await deliver(
      socket,
      5,
      fragment(req, 106, [22], {
        base: 100,
        offset: 1,
        part: 1,
        total: 2,
        start: 2,
      }),
    );
    expect(acks(socket)).toHaveLength(6);
    expect(api.lastError.value?.code).toBe('snapshot_required');
  });
  it('discards a retired subscription without acknowledging it or blocking its successor', async () => {
    const { api, req, socket } = await monitor();
    api.subscribe(101, 1);
    await deliver(socket, 1, fragment(req, 10, [10]));
    expect(acks(socket)).toEqual([]);
    const current = grant(socket);
    await deliver(socket, 2, fragment(current, 11, [11]));
    expect(acks(socket)).toEqual([receipt(2, 11)]);
    expect(values(api)[0]).toBe(11);
    await deliver(
      socket,
      3,
      fragment(req, 12, [1]),
      fragment(current, 12, [2]),
    );
    expect(acks(socket)).toHaveLength(1);
    expect(api.baselineAccepted.value).toBe(false);
  });

  it('fences a switch during the Vue flush and frees the new slot immediately', async () => {
    const { api, req, socket } = await monitor();
    const unwatch = watch(
      api.snapshots,
      (state) => {
        if (state.size > 0) api.subscribe(101, 1);
      },
      { flush: 'post' },
    );
    await deliver(socket, 1, fragment(req, 10, [10]));
    unwatch();
    expect(acks(socket)).toHaveLength(0);
    expect(api.snapshots.value.size).toBe(0);
    const current = grant(socket);
    await deliver(socket, 2, fragment(current, 1, [33]));
    expect(acks(socket)).toEqual([receipt(2, 1)]);
  });

  it.each([
    'part',
    'offset',
    'transfer',
    'version',
    'scope',
    'generation',
    'missing',
    'duplicate',
    'order',
  ])('discards a staged transfer on invalid %s', async (fault) => {
    const { api, socket, req } = await monitor();
    await deliver(socket, 1, fragment(req, 10, [11], { total: 2, more: true }));
    const last = fragment(req, 10, [12], { offset: 1, part: 1, total: 2 });
    switch (fault) {
      case 'duplicate': {
        last.changes[0] = {
          op: 'upsert',
          scope: 'telemetry',
          slot: 1,
          sample: makeSample(1, 'A', 9),
        };
        break;
      }
      case 'generation': {
        last.header.activation_generation = '2';
        break;
      }
      case 'missing': {
        last.changes = [];
        break;
      }
      case 'offset': {
        last.header.offset = 2;
        break;
      }
      case 'order': {
        for (const change of last.changes) change.slot = 0;
        break;
      }
      case 'part': {
        last.header.part = 2;
        break;
      }
      case 'scope': {
        for (const change of last.changes) change.scope = 'client';
        break;
      }
      case 'transfer': {
        last.header.transfer_id = token(81);
        break;
      }
      case 'version': {
        last.header.version = '11';
        break;
      }
    }
    await deliver(socket, 2, last);
    expect(acks(socket)).toEqual([receipt(1, 10, 'staged')]);
    expect(api.snapshots.value.size).toBe(0);
    expect(socket.closeCalls.at(-1)?.code).toBe(4008);
  });

  it.each([
    'base mismatch',
    'invalid second device value',
    'mixed subscriptions',
  ])('never publishes the first device before rejecting %s', async (fault) => {
    const { api, socket, req } = await monitor([101, 102]);
    await deliver(socket, 1, fragment(req, 10, [10]));
    expect(api.baselineAccepted.value).toBe(false);
    await deliver(socket, 2, fragment(req, 12, [20], { device: 102 }));
    expect(api.baselineAccepted.value).toBe(true);
    const before = api.snapshots.value;
    const seen: string[] = [];
    const stop = watch(
      api.snapshots,
      (view) => {
        const snap = view.get(101);
        if (snap) seen.push(snap.version);
      },
      { flush: 'sync' },
    );
    const tail = fragment(
      req,
      14,
      [fault === 'invalid second device value' ? 2 ** 31 : 90],
      {
        device: 102,
        base: fault === 'base mismatch' ? 11 : 12,
      },
    );
    if (fault === 'mixed subscriptions') tail.header.request_id = 'retired';
    await deliver(socket, 3, fragment(req, 13, [99], { base: 10 }), tail);
    stop();
    expect(seen).toEqual([]);
    expect(before.get(101)?.version).toBe('10');
    expect(before.get(102)?.version).toBe('12');
    expect(before.get(102)?.pages.get(0)?.get(0)?.sample.value).toBe(20);
    expect(before.get(101)?.pages.get(0)?.get(0)?.sample.value).toBe(10);
    expect(acks(socket)).toEqual([receipt(1, 10), receipt(2, 12)]);
    expect(socket.closeCalls.at(-1)).toEqual({
      code: 4008,
      reason: 'snapshot_required',
    });
    expect(api.lastError.value?.code).toBe('snapshot_required');
    await vi.advanceTimersByTimeAsync(1500);
    const fresh = latestSocket();
    expect(fresh).not.toBe(socket);
    fresh.open();
    const next = grant(fresh, [101, 102]);
    await deliver(
      fresh,
      1,
      fragment(next, 16, [1600]),
      fragment(next, 17, [1700], { device: 102 }),
    );
    expect(acks(fresh)).toHaveLength(1);
    expect(api.snapshots.value.get(101)?.version).toBe('16');
    expect(values(api)[0]).toBe(1600);
    expect(api.baselineAccepted.value).toBe(true);
  });

  it('cancels a staged selection immediately on revocation', async () => {
    const { api, socket, req } = await monitor();
    await deliver(socket, 1, fragment(req, 10, [10], { total: 2, more: true }));
    socket.receive({ type: 'error', code: 'permission_revoked' });
    await deliver(
      socket,
      2,
      fragment(req, 10, [20], { total: 2, part: 1, offset: 1 }),
    );
    expect(api.snapshots.value.size).toBe(0);
    expect(acks(socket)).toEqual([receipt(1, 10, 'staged')]);
    expect(api.catchingUp.value).toBe(false);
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

describe('coverage loss during a frozen transfer', () => {
  async function stalledAtLastHeartbeat(setElapsed: (elapsed: number) => void) {
    const { api, req, socket } = await monitor([101, 102]);
    const notice = {
      type: 'device_error',
      activation_generation: '1',
      code: 'coverage_gap',
      device_id: 101,
      request_id: req,
      subscription_id: subscription,
    };
    for (let turn = 0; turn < 30; turn++) {
      setElapsed(4000 * turn);
      await deliver(
        socket,
        turn + 1,
        fragment(req, turn + 1, [1], { more: true, total: 2 }),
        fragment(req, turn + 1, [2], { device: 102, transfer: 101 + turn }),
      );
      socket.receive(notice);
      await settle();
    }
    setElapsed(119_950);
    const partial = fragment(req, 31, [7], { more: true, total: 2 });
    const healthy = fragment(req, 31, [9], { device: 102, transfer: 131 });
    await deliver(socket, 31, partial, healthy);
    expect(acks(socket)).toHaveLength(31);
    expect(acks(socket).at(-1)).toEqual({
      type: 'ack',
      sequence: '31',
      receipts: [
        { transfer_id: token(31), state: 'staged', part: 0 },
        { transfer_id: token(131), state: 'applied', part: 0 },
      ],
    });
    expect(api.catchingUp.value).toBe(true);
    expect(api.snapshots.value.get(102)?.version).toBe('31');
    return { api, healthy, notice, partial, req, socket };
  }

  it.each([
    { elapsed: 119_999, heartbeatFirst: false },
    { elapsed: 120_000, heartbeatFirst: false },
    { elapsed: 120_000, heartbeatFirst: true },
    { elapsed: 120_001, heartbeatFirst: true },
  ])(
    'keeps the healthy view when a withdrawal crosses the heartbeat at $elapsed ms, heartbeat first $heartbeatFirst',
    async ({ elapsed, heartbeatFirst }) => {
      const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
      const advance = (ms: number) => {
        timer.mockReturnValue(ms + 1);
      };
      try {
        const { api, healthy, notice, partial, req, socket } =
          await stalledAtLastHeartbeat(advance);
        const committed = api.snapshots.value.get(102);
        const expire = async () => {
          advance(120_000);
          socket.receive({ type: 'pong', ts: Date.now() });
          await vi.advanceTimersByTimeAsync(2000);
        };
        if (heartbeatFirst) await expire();
        advance(elapsed);
        socket.receive(notice);
        await settle();
        if (!heartbeatFirst) await expire();
        socket.receive(notice);
        await settle();
        expect(socket.closeCalls).toEqual([]);
        expect(api.lastError.value?.code).toBe('stream_transfer_expired');
        expect(api.catchingUp.value).toBe(false);
        expect(api.snapshots.value.get(102)).toBe(committed);
        expect(api.snapshots.value.has(101)).toBe(false);
        expect(lastSubscribeRequestId(socket)).toBe(req);
        await deliver(socket, 31, partial, healthy);
        expect(acks(socket)).toHaveLength(31);
        const next = fragment(req, 32, [10], { device: 102, transfer: 132 });
        await deliver(socket, 32, next);
        expect(acks(socket).at(-1)).toEqual(receipt(32, 132));
        expect(api.snapshots.value.get(102)?.version).toBe('32');
        socket.receive(notice);
        await deliver(socket, 32, next);
        expect(acks(socket)).toHaveLength(33);
        expect(acks(socket).at(-1)).toEqual(receipt(32, 132));
        expect(api.snapshots.value.has(101)).toBe(false);
        expect(socket.closeCalls).toEqual([]);
      } finally {
        timer.mockRestore();
      }
    },
  );

  it.each([
    { activation_generation: '2' },
    { subscription_id: token(600) },
    { code: 'item_too_large' },
    { code: 'transfer_limit' },
  ])('rejects an unrelated notice after local expiry: %j', async (changed) => {
    const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
    try {
      const { notice, socket } = await stalledAtLastHeartbeat((ms) => {
        timer.mockReturnValue(ms + 1);
      });
      timer.mockReturnValue(120_001);
      socket.receive({ type: 'pong', ts: Date.now() });
      await vi.advanceTimersByTimeAsync(2000);
      socket.receive({ ...notice, ...changed });
      await settle();
      expect(socket.closeCalls).toEqual([
        { code: 4008, reason: 'snapshot_required' },
      ]);
      expect(acks(socket)).toHaveLength(31);
    } finally {
      timer.mockRestore();
    }
  });

  it('never reopens an expired selection when the peer sends another cut after withdrawal', async () => {
    const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
    try {
      const { api, notice, req, socket } = await stalledAtLastHeartbeat(
        (ms) => {
          timer.mockReturnValue(ms + 1);
        },
      );
      timer.mockReturnValue(120_001);
      await vi.advanceTimersByTimeAsync(2000);
      socket.receive(notice);
      await settle();
      await deliver(
        socket,
        32,
        fragment(req, 32, [1], { more: true, total: 2 }),
      );
      expect(acks(socket)).toHaveLength(31);
      expect(api.snapshots.value.has(101)).toBe(false);
      expect(api.snapshots.value.get(102)?.version).toBe('31');
      expect(socket.sent.at(-1)).toMatchObject({
        type: 'subscribe',
        device_ids: [102],
      });
      expect(socket.closeCalls).toEqual([]);
    } finally {
      timer.mockRestore();
    }
  });

  it('rejects a withdrawal following a terminal notice from the same peer', async () => {
    const { req, socket } = await monitor([101, 102]);
    const notice = {
      type: 'device_error',
      device_id: 101,
      activation_generation: '1',
      request_id: req,
      subscription_id: subscription,
    };
    socket.receive({ ...notice, code: 'transfer_expired' });
    socket.receive({ ...notice, code: 'transfer_expired' });
    await settle();
    expect(socket.closeCalls).toEqual([]);
    socket.receive({ ...notice, code: 'coverage_gap' });
    await settle();
    expect(socket.closeCalls).toEqual([
      { code: 4008, reason: 'snapshot_required' },
    ]);
  });

  it.each([119_999, 120_000, 120_001, 120_199])(
    'keeps a healthy neighbor when the first new recovery fragment arrives after %i ms',
    async (elapsed) => {
      const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
      try {
        const { api, req, socket } = await monitor([101, 102]);
        for (let turn = 0; turn < 30; turn++) {
          timer.mockReturnValue(1 + 4000 * turn);
          await deliver(
            socket,
            turn + 1,
            fragment(req, turn + 1, [1], { more: true, total: 2 }),
            fragment(req, turn + 1, [2], { device: 102, transfer: 101 + turn }),
          );
          socket.receive({
            type: 'device_error',
            activation_generation: '1',
            code: 'coverage_gap',
            device_id: 101,
            request_id: req,
            subscription_id: subscription,
          });
          await settle();
        }
        const committed = api.snapshots.value.get(102);
        expect(committed?.version).toBe('30');
        expect(api.catchingUp.value).toBe(false);
        timer.mockReturnValue(1 + elapsed);
        const incoming = fragment(req, 31, [7], { more: true, total: 2 });
        const healthy = fragment(req, 31, [9], { device: 102, transfer: 131 });
        await deliver(socket, 31, incoming, healthy);
        expect(socket.closeCalls).toEqual([]);
        expect(api.status.value).toBe('connected');
        expect(api.snapshots.value.has(101)).toBe(false);
        if (elapsed < 120_000) {
          expect(lastSubscribeRequestId(socket)).toBe(req);
          expect(api.snapshots.value.get(102)?.version).toBe('31');
          expect(acks(socket).at(-1)).toEqual({
            type: 'ack',
            sequence: '31',
            receipts: [
              { transfer_id: token(31), state: 'staged', part: 0 },
              { transfer_id: token(131), state: 'applied', part: 0 },
            ],
          });
          return;
        }
        expect(api.lastError.value?.code).toBe('stream_transfer_expired');
        expect(api.snapshots.value.get(102)).toBe(committed);
        expect(api.baselineAccepted.value).toBe(false);
        expect(acks(socket)).toHaveLength(30);
        expect(socket.sent.at(-1)).toMatchObject({
          type: 'subscribe',
          device_ids: [102],
        });
        const renewed = lastSubscribeRequestId(socket);
        expect(renewed).not.toBe(req);
        await deliver(socket, 31, incoming, healthy);
        expect(acks(socket)).toHaveLength(30);
        expect(lastSubscribeRequestId(socket)).toBe(renewed);
        grant(socket, [102]);
        expect(api.snapshots.value.get(102)).toBe(committed);
        await deliver(
          socket,
          32,
          fragment(renewed, 31, [9], { device: 102, transfer: 132 }),
        );
        expect(acks(socket).at(-1)).toEqual(receipt(32, 132));
        expect(api.baselineAccepted.value).toBe(true);
        expect(api.snapshots.value.get(102)?.version).toBe('31');
        expect(socket.closeCalls).toEqual([]);
      } finally {
        timer.mockRestore();
      }
    },
  );

  it.each([
    'generation',
    'subscription',
    'version',
    'delta',
    'reused',
    'foreign sibling',
  ])(
    'does not accept a %s conflict as a late recovery frame',
    async (fault) => {
      const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
      try {
        const { req, socket } = await monitor([101, 102]);
        await deliver(
          socket,
          1,
          fragment(req, 3, [1], { more: true, total: 2 }),
          fragment(req, 7, [2], { device: 102, transfer: 101 }),
        );
        socket.receive({
          type: 'device_error',
          code: 'coverage_gap',
          activation_generation: '1',
          device_id: 101,
          request_id: req,
          subscription_id: subscription,
        });
        await settle();
        timer.mockReturnValue(120_001);
        const late = fragment(req, 4, [5], { more: true, total: 2 });
        const other = fragment(req, 8, [9], { device: 102, transfer: 102 });
        if (fault === 'generation') late.header.activation_generation = '2';
        if (fault === 'subscription') late.header.subscription_id = token(888);
        if (fault === 'version') late.header.version = '3';
        if (fault === 'delta')
          late.header.transfer = { kind: 'delta', base_version: '3' };
        if (fault === 'reused') late.header.transfer_id = token(3);
        if (fault === 'foreign sibling')
          other.header.activation_generation = '2';
        await deliver(socket, 2, late, other);
        expect(acks(socket)).toHaveLength(1);
        expect(socket.closeCalls.at(-1)).toEqual({
          code: 4008,
          reason: 'snapshot_required',
        });
      } finally {
        timer.mockRestore();
      }
    },
  );

  it('bounds repeated gaps across transfers while an unaffected device keeps advancing', async () => {
    const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
    try {
      const { api, socket, req } = await monitor([101, 102]);
      for (let turn = 0; turn < 30; turn++) {
        timer.mockReturnValue(1 + turn * 4000);
        await deliver(
          socket,
          turn + 1,
          fragment(req, turn + 1, [1], { more: true, total: 2 }),
          fragment(req, turn + 1, [2], { device: 102, transfer: 101 + turn }),
        );
        socket.receive({
          type: 'device_error',
          code: 'coverage_gap',
          activation_generation: '1',
          device_id: 101,
          request_id: req,
          subscription_id: subscription,
        });
        await settle();
        expect(api.snapshots.value.has(101)).toBe(false);
        expect(api.snapshots.value.get(102)?.version).toBe(String(turn + 1));
      }
      timer.mockReturnValue(120_001);
      await deliver(
        socket,
        31,
        fragment(req, 31, [3], { device: 102, transfer: 131 }),
      );
      expect(api.lastError.value?.code).toBe('stream_transfer_expired');
      expect(api.snapshots.value.get(102)?.version).toBe('31');
      expect(acks(socket)).toHaveLength(31);
      expect(socket.closeCalls).toHaveLength(0);
      expect(lastSubscribeRequestId(socket)).toBe(req);
      api.subscribe([101, 102], 1);
      const retry = grant(socket, [101, 102]);
      await deliver(
        socket,
        32,
        fragment(retry, 33, [4]),
        fragment(retry, 32, [5], { device: 102, transfer: 132 }),
      );
      expect(api.baselineAccepted.value).toBe(true);
      expect(api.lastError.value).toBeNull();
    } finally {
      timer.mockRestore();
    }
  });

  it('retires only the affected view and permits a new snapshot on the same grant', async () => {
    const { api, socket, req } = await monitor([101, 102]);
    await deliver(
      socket,
      1,
      fragment(req, 10, [1]),
      fragment(req, 1, [2], { device: 102, transfer: 101 }),
    );
    await deliver(socket, 2, fragment(req, 11, [3], { more: true, total: 2 }));
    expect(api.snapshots.value.get(101)?.version).toBe('10');
    socket.receive({
      type: 'device_error',
      code: 'coverage_gap',
      activation_generation: '1',
      device_id: 101,
      request_id: req,
      subscription_id: subscription,
    });
    await settle();
    expect(api.snapshots.value.has(101)).toBe(false);
    expect(api.snapshots.value.get(102)?.version).toBe('1');
    await deliver(
      socket,
      3,
      fragment(req, 2, [4], { device: 102, transfer: 102 }),
    );
    await deliver(socket, 4, fragment(req, 13, [5], { more: true, total: 2 }));
    expect(api.snapshots.value.has(101)).toBe(false);
    await deliver(
      socket,
      5,
      fragment(req, 13, [6], { offset: 1, part: 1, total: 2 }),
    );
    expect(api.snapshots.value.get(101)?.version).toBe('13');
    expect(api.snapshots.value.get(102)?.version).toBe('2');
    expect(acks(socket)).toHaveLength(5);
    expect(socket.closeCalls).toHaveLength(0);
  });
  it('does not forget the version floor after a gap', async () => {
    const { api, socket, req } = await monitor();
    await deliver(socket, 1, fragment(req, 10, [1]));
    socket.receive({
      type: 'device_error',
      code: 'coverage_gap',
      activation_generation: '1',
      device_id: 101,
      request_id: req,
      subscription_id: subscription,
    });
    await settle();
    expect(socket.closeCalls).toHaveLength(0);
    await deliver(socket, 2, fragment(req, 9, [2]));
    expect(acks(socket)).toHaveLength(1);
    expect(api.snapshots.value.has(101)).toBe(false);
    expect(socket.closeCalls).toHaveLength(1);
  });
});

it('never resends a staged receipt after the device loses coverage', async () => {
  const { api, socket, req } = await monitor([101, 102]);
  const a = fragment(req, 5, [1], { more: true, total: 2 });
  const b = fragment(req, 2, [2], { device: 102, transfer: 22 });
  await deliver(socket, 1, a, b);
  expect(acks(socket)).toHaveLength(1);
  socket.receive({
    type: 'device_error',
    code: 'coverage_gap',
    activation_generation: '1',
    device_id: 101,
    request_id: req,
    subscription_id: subscription,
  });
  await settle();
  await deliver(socket, 1, a, b);
  expect(acks(socket)).toHaveLength(1);
  expect(api.snapshots.value.has(101)).toBe(false);
  expect(api.snapshots.value.get(102)?.version).toBe('2');
  await deliver(
    socket,
    2,
    fragment(req, 3, [3], { device: 102, transfer: 23 }),
  );
  expect(api.snapshots.value.get(102)?.version).toBe('3');
  expect(socket.closeCalls).toHaveLength(0);
});

it('renews only healthy devices on the same socket when a mixed receipt includes an expired part', async () => {
  const timer = vi.spyOn(performance, 'now').mockReturnValue(1);
  try {
    const { api, req, socket } = await monitor([101, 102]);
    await deliver(
      socket,
      1,
      fragment(req, 10, [1], { more: true, total: 2 }),
      fragment(req, 1, [1], { device: 102, transfer: 21 }),
    );
    timer.mockReturnValue(30_003);
    await deliver(
      socket,
      2,
      fragment(req, 10, [2], { offset: 1, part: 1, total: 2 }),
      fragment(req, 2, [2], { device: 102, transfer: 22 }),
    );
    expect(acks(socket)).toHaveLength(1);
    expect(socket.sent.at(-1)).toMatchObject({
      type: 'subscribe',
      device_ids: [102],
    });
    const next = grant(socket, [102]);
    expect(next).not.toBe(req);
    await deliver(
      socket,
      3,
      fragment(next, 3, [3], { device: 102, transfer: 23 }),
    );
    expect(api.snapshots.value.get(102)?.version).toBe('3');
    expect(api.snapshots.value.has(101)).toBe(false);
    expect(acks(socket)).toHaveLength(2);
    expect(socket.closeCalls).toHaveLength(0);
  } finally {
    timer.mockRestore();
  }
});
