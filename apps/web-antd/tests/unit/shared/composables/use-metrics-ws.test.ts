import { effectScope, nextTick, reactive, watch } from 'vue';

import { useAccessStore } from '@vben/stores';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMetricsWs } from '#/shared/composables/use-metrics-ws';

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

async function settle() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

const scopes: Array<ReturnType<typeof effectScope>> = [];

function createMetrics() {
  const scope = effectScope();
  scopes.push(scope);
  const api = scope.run(() => useMetricsWs());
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

async function subscribed() {
  const api = createMetrics();
  api.connect();
  await settle();
  const socket = MockSocket.instances.at(-1);
  if (!socket) throw new Error('no metrics socket');
  socket.open();
  api.subscribeDevice(1);
  api.subscribeApp(2);
  const id = '95dff60d-1209-4ea4-b14f-22316168b97';
  const [device, app] = socket.sent
    .filter((s) => s.type === 'subscribe')
    .map((s, i) => {
      const subscription_id = id + i;
      const { request_id, scope, id: target } = s;
      socket.receive({
        type: 'subscribed',
        scope,
        id: target,
        subscription_id,
        request_id,
      });
      return {
        type: 'snapshot',
        scope,
        id: target,
        request_id,
        subscription_id,
        transfer_id: id + (i + 2),
        ts: '1700000000000',
      };
    });
  return {
    api,
    socket,
    device: {
      ...device,
      data: {
        rows: [
          {
            channel_id: 1,
            device_id: 101,
            device_type: 'probe',
            device_name: 'D1',
            status: 1,
            avg_collect_latency_ms: '1',
            collect_fail_total: '0',
            collect_success_total: '10',
            collect_timeout_total: '0',
            last_activity_ms: '0',
            last_collect_latency_ms: '0',
            last_report_ms: '0',
            report_dropped_total: '0',
            report_fail_total: '0',
            report_success_total: '0',
          },
        ],
      },
    },
    app: {
      ...app,
      data: {
        actor_state: 1,
        app_id: 2,
        name: 'app',
        plugin_id: 1,
        connection_state: {
          phase: 'Connected',
          attempt: '1',
          emitted_at_unix_ms: '1700000000000',
          phase_entered_at_unix_ms: '1700000000000',
          backoff: null,
          budget: { exhausted: false, remaining_hint: null },
          last_failure: null,
        },
        metrics: {
          avg_latency_ms: 0,
          errors: '0',
          last_error: null,
          last_sent: null,
          messages_dropped: '0',
          messages_sent: '1',
          retries: '0',
        },
      },
    },
  };
}

describe('metrics transaction', () => {
  it.each(['transfer', 'time', 'calendar'])(
    'refuses a replayed or invalid %s after a newer metrics snapshot',
    async (fault) => {
      const { socket, app } = await subscribed();
      for (const sequence of [1, 2, 3]) {
        const message = {
          ...app,
          ts: String(
            1_700_000_000_000 +
              (sequence === 3 && fault === 'time' ? 1 : sequence),
          ),
          transfer_id: `95dff60d-1209-4ea4-b14f-22316168b97${sequence === 3 && fault === 'transfer' ? 1 : sequence}`,
          data: {
            ...app.data,
            metrics: {
              ...app.data.metrics,
              last_sent:
                sequence === 3 && fault === 'calendar'
                  ? '2026-02-29T00:00:00Z'
                  : '2024-02-29T00:00:00.123456789Z',
            },
          },
        };
        socket.receive({
          type: 'batch',
          sequence: String(sequence),
          messages: [message],
        });
        await settle();
      }
      expect(socket.sent.filter((item) => item.type === 'ack')).toHaveLength(2);
      expect(socket.closeCalls).toHaveLength(1);
    },
  );

  it.each(['timestamp', 'identity', 'request', 'counter'])(
    'never exposes the valid first row of a batch with invalid %s',
    async (fault) => {
      const { api, socket, device, app } = await subscribed();
      const sizes: number[] = [];
      const stop = watch(api.rowsByDeviceId, (rows) => sizes.push(rows.size), {
        flush: 'sync',
      });
      const bad = { ...app };
      if (fault === 'timestamp') bad.ts = 'invalid';
      if (fault === 'identity') bad.data.app_id = 3;
      if (fault === 'request') bad.request_id = 'old';
      if (fault === 'counter') bad.data.metrics.retries = '1e6';
      socket.receive({ type: 'batch', sequence: '1', messages: [device, bad] });
      await settle();
      stop();
      expect(sizes).not.toContain(1);
      expect(api.rowsByDeviceId.value.size).toBe(0);
      expect(api.appSnapshot.value).toBeNull();
      expect(socket.sent.some((s) => s.type === 'ack')).toBe(false);
      expect(api.lastError.value?.code).toBe('snapshot_required');
    },
  );
  it('publishes all current scopes before returning applied receipts in order', async () => {
    const { api, socket, device, app } = await subscribed();
    socket.receive({ type: 'batch', sequence: '1', messages: [device, app] });
    expect(socket.sent.some((s) => s.type === 'ack')).toBe(false);
    await settle();
    expect(api.rowsByDeviceId.value.get(101)?.collect_success_total).toBe('10');
    expect(api.appSnapshot.value?.app_id).toBe(2);
    expect(socket.sent.at(-1)).toEqual({
      type: 'ack',
      sequence: '1',
      receipts: [device, app].map((s) => ({
        part: 0,
        state: 'applied',
        transfer_id: s.transfer_id,
      })),
    });
  });
});
