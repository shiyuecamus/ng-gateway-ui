import type {
  StreamControl,
  StreamReceipt,
} from '@vben/types/generated/ws-monitor-request';
import type { GatewayWsConnectionStatus } from '@vben/types/ws';

import type { AuthTicketRequest } from '#/api/generated/auth-ticket-request';
import type { AuthTicketView } from '#/api/generated/auth-ticket-view';

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';

import { useAppConfig } from '@vben/hooks';
import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/api/request';
import { $t } from '#/locales';

export function buildWsUrl(endpoint: 'metrics' | 'monitor'): string {
  const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
  const base = new URL(apiURL, window.location.origin);
  const url = new URL(base);
  url.pathname = `${base.pathname.replace(/\/$/, '')}/ws/${endpoint}`;
  url.search = '';
  url.hash = '';
  url.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export class StreamLimitError extends Error {}
export function validStreamId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(value)
  );
}

type AcceptedBatch = {
  baseline: boolean;
  receipts: StreamReceipt[];
};
export interface UseGatewayWsOptions<ServerMsg extends { type: string }> {
  endpoint: 'metrics' | 'monitor';
  autoReconnectDelay?: number;
  /** A superseded request returns null. Every other batch needs explicit per-item receipts. */
  applyBatch: (
    messages: Extract<ServerMsg, { type: 'fragment' | 'snapshot' }>[],
    current: () => boolean,
    bytes: number,
  ) => Promise<AcceptedBatch | null>;
  onSubscribed: (message: Extract<ServerMsg, { type: 'subscribed' }>) => void;
  onDeviceError?: (
    message: Extract<ServerMsg, { type: 'device_error' }>,
  ) => boolean;
  onConnected: () => void;
  checkProgress?: () => boolean;
  onDisconnected: () => void;
}

const terminalErrors = new Set([
  'invalid_stream_request',
  'permission_revoked',
  'stream_item_too_large',
  'unsupported_stream_protocol',
]);
const maxInboundBytes = 1024 * 1024;
const encoder = new TextEncoder();

/** UTC timestamps emitted by chrono must survive parsing without calendar normalization. */
export function validStreamTime(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.(?:\d{3}){1,3})?Z$/.test(value)
  )
    return false;
  const instant = Date.parse(value);
  return (
    Number.isFinite(instant) &&
    new Date(instant).toISOString().slice(0, 19) === value.slice(0, 19)
  );
}

function encodedLength(text: string): number {
  if (text.length > maxInboundBytes) return text.length;
  return encoder.encode(text).byteLength;
}

/** Each attempt obtains a fresh one-time ticket; neither JWTs nor tickets enter URLs. */
export function useGatewayWs<
  ServerMsg extends { type: string },
  ClientMsg extends { type: 'subscribe' | 'unsubscribe' },
>(options: UseGatewayWsOptions<ServerMsg>) {
  const accessStore = useAccessStore();
  const status = ref<GatewayWsConnectionStatus>('disconnected');
  const lastError = shallowRef<null | { code: string; message: string }>(null);
  const lastPongAt = ref(0);
  const lastPongRttMs = ref<null | number>(null);
  const wsStatus = ref<'CLOSED' | 'CONNECTING' | 'OPEN'>('CLOSED');
  let socket: null | WebSocket = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let requested = false;
  let generation = 0;
  let receiving = false;
  let selection = 0;
  let previous: undefined | { ack: string | undefined; raw: string };
  let lastSequence = 0n;
  let lastInbound = 0;
  let reconnectAttempts = 0;

  function clearTimers() {
    clearTimeout(timer);
    clearInterval(heartbeat);
    timer = undefined;
    heartbeat = undefined;
  }

  function retire() {
    selection++;
    receiving = false;
    // A selection change revokes the receipt, but the same socket may
    // still see an exact duplicate of its last, now unacknowledged batch.
    if (previous) previous.ack = undefined;
  }
  function invalidate() {
    retire();
    previous = undefined;
    options.onDisconnected();
    lastPongAt.value = 0;
    lastPongRttMs.value = null;
  }

  function reconnect() {
    if (!requested || !accessStore.accessToken) return;
    status.value = 'reconnecting';
    const delay = Math.min(
      30_000,
      (options.autoReconnectDelay ?? 1000) *
        2 ** Math.min(reconnectAttempts++, 5),
    );
    timer = setTimeout(() => void open(), delay + Math.random() * 250);
  }

  async function open() {
    if (
      !requested ||
      !accessStore.accessToken ||
      wsStatus.value === 'CONNECTING' ||
      wsStatus.value === 'OPEN'
    )
      return;
    clearTimeout(timer);
    const attempt = ++generation;
    wsStatus.value = 'CONNECTING';
    try {
      const endpoint = options.endpoint;
      const url = buildWsUrl(endpoint);
      const input: AuthTicketRequest = { endpoint };
      const ticket = await requestClient.post<AuthTicketView>(
        '/auth/ws-ticket',
        input,
      );
      if (attempt !== generation || !requested || !accessStore.accessToken)
        return;
      if (ticket.protocol !== 'ng-gateway-stream.v2') {
        requested = false;
        status.value = 'disconnected';
        wsStatus.value = 'CLOSED';
        lastError.value = {
          code: 'unsupported_stream_protocol',
          message: $t('authentication.streamConnectionFailed'),
        };
        return;
      }
      const current = new WebSocket(url, [
        ticket.protocol,
        ticket.ticket_protocol,
      ]);
      socket = current;
      current.addEventListener('open', () => {
        if (attempt !== generation || current !== socket) {
          current.close();
          return;
        }
        if (current.protocol !== ticket.protocol) {
          requested = false;
          lastError.value = {
            code: 'unsupported_stream_protocol',
            message: $t('authentication.streamConnectionFailed'),
          };
          current.close(4008, 'unsupported_stream_protocol');
          return;
        }
        wsStatus.value = 'OPEN';
        status.value = 'connected';
        receiving = false;
        lastSequence = 0n;
        lastInbound = Date.now();
        options.onConnected();
        const activeHeartbeat = setInterval(() => {
          if (attempt !== generation || current !== socket) {
            clearInterval(activeHeartbeat);
            return;
          }
          // Browser suspension or a lost network path invalidates presentation immediately on resume.
          try {
            if (Date.now() - lastInbound > 5000)
              throw new Error('Inactive transport');
            if (options.checkProgress?.() && previous) previous.ack = undefined;
            ping();
          } catch {
            invalidate();
            current.close(4008, 'snapshot_required');
          }
        }, 2000);
        heartbeat = activeHeartbeat;
      });
      current.addEventListener('message', async (event: MessageEvent) => {
        const revision = selection;
        const active = () =>
          attempt === generation &&
          current === socket &&
          current.readyState === WebSocket.OPEN &&
          revision === selection;
        if (!active()) return;
        try {
          if (typeof event.data !== 'string' || Date.now() - lastInbound > 5000)
            throw new Error('Invalid or stale stream frame');
          const raw = event.data;
          const bytes = encodedLength(raw);
          if (bytes > maxInboundBytes) throw new StreamLimitError();
          const message = JSON.parse(raw);
          lastInbound = Date.now();
          if (message.type === 'batch') {
            if (
              receiving ||
              typeof message.sequence !== 'string' ||
              !/^[1-9]\d{0,19}$/.test(message.sequence) ||
              !Array.isArray(message.messages) ||
              message.messages.length === 0 ||
              message.messages.length > 128
            ) {
              throw new Error('Invalid batch envelope');
            }
            const sequence = BigInt(message.sequence);
            if (sequence === lastSequence && previous?.raw === raw) {
              if (previous.ack !== undefined) current.send(previous.ack);
              return;
            }
            if (
              sequence !== lastSequence + 1n ||
              sequence > 18_446_744_073_709_551_615n
            )
              throw new Error('Invalid batch sequence');
            for (const item of message.messages) {
              if (
                item?.type !==
                (options.endpoint === 'monitor' ? 'fragment' : 'snapshot')
              )
                throw new Error('Invalid batch member');
            }
            lastSequence = sequence;
            previous = { raw, ack: undefined };
            receiving = true;
            const result = await options.applyBatch(
              message.messages,
              active,
              bytes,
            );
            if (!active()) return;
            receiving = false;
            if (result === null) return;
            if (result.receipts.length !== message.messages.length)
              throw new Error('Incomplete stream receipts');
            const payload: Extract<StreamControl, { type: 'ack' }> = {
              type: 'ack',
              sequence: message.sequence,
              receipts: result.receipts,
            };
            const ack = JSON.stringify(payload);
            current.send(ack);
            previous = { raw, ack };
            if (result.baseline) {
              reconnectAttempts = 0;
              lastError.value = null;
            }
          } else if (
            message.type === 'pong' &&
            Number.isSafeInteger(message.ts)
          ) {
            lastPongAt.value = Date.now();
            lastPongRttMs.value = Math.max(0, Date.now() - message.ts);
          } else if (message.type === 'subscribed') {
            options.onSubscribed(message);
          } else if (message.type === 'device_error' && options.onDeviceError) {
            if (receiving)
              throw new Error('Device error during batch application');
            if (!options.onDeviceError(message)) return;
            // An exact duplicate still identifies the previous sequence, but
            // its combined receipt cannot outlive a withdrawn device.
            if (previous) previous.ack = undefined;
            const reason:
              | 'coverage_gap'
              | 'item_too_large'
              | 'transfer_expired'
              | 'transfer_limit' = message.code;
            const labels = {
              coverage_gap: 'authentication.streamCoverageGap',
              item_too_large: 'authentication.streamItemTooLarge',
              transfer_expired: 'authentication.streamTransferExpired',
              transfer_limit: 'authentication.streamTransferLimit',
            };
            lastError.value = {
              code: `stream_${reason}`,
              message: $t(labels[reason]),
            };
          } else if (
            message.type === 'error' &&
            typeof message.code === 'string'
          ) {
            const code = message.code;
            if (terminalErrors.has(code)) requested = false;
            lastError.value = {
              code,
              message: $t(
                code === 'stream_item_too_large'
                  ? 'authentication.streamItemTooLarge'
                  : 'authentication.streamSnapshotRequired',
              ),
            };
            invalidate();
            current.close(4008, 'stream_error');
          } else {
            throw new Error('Unrecognized stream message');
          }
        } catch (error) {
          if (!active()) return;
          if (error instanceof StreamLimitError) {
            requested = false;
            lastError.value = {
              code: 'stream_transfer_limit',
              message: $t('authentication.streamTransferLimit'),
            };
            invalidate();
            current.close(4008, 'stream_transfer_limit');
            return;
          }
          lastError.value = {
            code: 'snapshot_required',
            message: $t('authentication.streamSnapshotRequired'),
          };
          invalidate();
          current.close(4008, 'snapshot_required');
        }
      });
      current.addEventListener('error', () => {
        if (attempt !== generation || current !== socket) return;
        lastError.value = {
          code: 'connection_failed',
          message: $t('authentication.streamConnectionFailed'),
        };
      });
      current.addEventListener('close', () => {
        if (attempt !== generation || current !== socket) return;
        clearTimers();
        socket = null;
        wsStatus.value = 'CLOSED';
        invalidate();
        status.value = 'disconnected';
        reconnect();
      });
    } catch (error) {
      if (attempt !== generation) return;
      wsStatus.value = 'CLOSED';
      invalidate();
      lastError.value = {
        code: 'ticket_failed',
        message: $t('authentication.streamConnectionFailed'),
      };
      const responseStatus = (error as { response?: { status?: number } })
        .response?.status;
      if (responseStatus === 401 || responseStatus === 403) {
        requested = false;
        status.value = 'disconnected';
      } else reconnect();
    }
  }

  function connect() {
    requested = true;
    if (status.value === 'disconnected') status.value = 'connecting';
    void open();
  }
  function disconnect() {
    requested = false;
    ++generation;
    clearTimers();
    socket?.close();
    socket = null;
    wsStatus.value = 'CLOSED';
    status.value = 'disconnected';
    invalidate();
  }
  function sendMessage(payload: ClientMsg) {
    retire();
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify(payload));
  }
  function ping() {
    const ts = Date.now();
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ type: 'ping', ts }));
    return ts;
  }
  watch(
    () => accessStore.accessToken,
    () => disconnect(),
  );
  onScopeDispose(disconnect);
  return {
    status,
    isConnected: computed(() => status.value === 'connected'),
    lastError,
    lastPongAt,
    lastPongRttMs,
    connect,
    disconnect,
    sendMessage,
    ping,
    wsStatus,
  };
}
