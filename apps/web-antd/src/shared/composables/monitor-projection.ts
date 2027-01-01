import type {
  MonitorRequest,
  StreamReceipt,
} from '@vben/types/generated/ws-monitor-request';
import type {
  FragmentHeader,
  MonitorChange,
  MonitorCounts,
  MonitorSample,
  MonitorWindow,
  WsMonitorView,
} from '@vben/types/generated/ws-monitor-view';
import type { MonitorDeviceSnapshot, MonitorEntry } from '@vben/types/monitor';

import { isCanonicalBinary } from '../scalar';
import {
  StreamLimitError,
  validStreamId,
  validStreamTime,
} from './use-gateway-ws';

const MAX_U64 = 18_446_744_073_709_551_615n;

function parseDecimalU64(raw: unknown, field: string): bigint {
  if (typeof raw !== 'string' || /^(?:0|[1-9]\d{0,19})$/.test(raw) === false) {
    throw new Error(`Invalid unsigned decimal ${field}`);
  }
  const value = BigInt(raw);
  if (value < 0n || value > MAX_U64) {
    throw new Error(`Out-of-range unsigned decimal ${field}`);
  }
  return value;
}

const qualityStates = new Set(['good', 'invalid', 'questionable', 'unknown']);
const timeStates = new Set([
  'invalid',
  'notBound',
  'notObserved',
  'notProvided',
  'partial',
  'provided',
  'uninterpreted',
]);

function decimalEpoch(value: unknown) {
  return (
    value === null ||
    (typeof value === 'string' &&
      /^(?:0|[1-9]\d{0,19})$/.test(value) &&
      (value.length < 20 || value <= '18446744073709551615'))
  );
}

function rawQuality(raw: MonitorSample['source_quality']['raw']) {
  return (
    raw === null ||
    (raw &&
      typeof raw.protocol === 'string' &&
      Number.isInteger(raw.bit_len) &&
      raw.bit_len >= 0 &&
      raw.bit_len <= 65_535 &&
      Array.isArray(raw.bytes) &&
      raw.bit_len <= raw.bytes.length * 8 &&
      raw.bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255))
  );
}

function nullableBoolean(value: unknown) {
  return value === null || typeof value === 'boolean';
}

function validClock(clock: MonitorSample['time_quality']) {
  return (
    clock === null ||
    (clock &&
      qualityStates.has(clock.validity) &&
      rawQuality(clock.raw) &&
      nullableBoolean(clock.clock_failure) &&
      nullableBoolean(clock.clock_not_synchronized) &&
      nullableBoolean(clock.leap_seconds_known) &&
      nullableBoolean(clock.substituted) &&
      nullableBoolean(clock.summer_time) &&
      (clock.accuracy === null ||
        (Number.isInteger(clock.accuracy) &&
          clock.accuracy >= 0 &&
          clock.accuracy <= 255)))
  );
}

function validDataTime(data: MonitorSample['data_time']) {
  if (data === null) return true;
  if (
    !data ||
    !validStreamTime(data.time) ||
    !['gatewayReceived', 'gatewayStateChanged', 'source'].includes(data.origin)
  )
    return false;
  const fallback = data.fallback;
  return (
    fallback === null ||
    (fallback &&
      (fallback.kind === 'unavailable'
        ? timeStates.has(fallback.status)
        : ['clockFailure', 'invalid', 'unsynchronized'].includes(
            fallback.kind,
          )))
  );
}

function validValue(sample: MonitorSample) {
  const { value, value_type: kind } = sample;
  if (kind === null || value === null) return kind === null && value === null;
  switch (kind) {
    case 0: {
      return typeof value === 'boolean';
    }
    case 1:
    case 2:
    case 3:
    case 4:
    case 5:
    case 6: {
      const bits = 8 * 2 ** Math.floor((kind - 1) / 2);
      const signed = kind % 2 === 1;
      return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= (signed ? -(2 ** (bits - 1)) : 0) &&
        value < 2 ** (signed ? bits - 1 : bits)
      );
    }
    case 7:
    case 8:
    case 13:
    case 14: {
      if (
        typeof value !== 'string' ||
        value.length > 40 ||
        !/^(?:0|-?[1-9]\d*)$/.test(value)
      )
        return false;
      const n = BigInt(value);
      if (kind === 8) return n >= 0n && n <= MAX_U64;
      const bound = kind === 14 ? 1n << 127n : 1n << 63n;
      return n >= -bound && n < bound;
    }
    case 9:
    case 10: {
      return typeof value === 'number'
        ? Number.isFinite(value)
        : typeof value === 'object' &&
            typeof value.ieee754_bits === 'string' &&
            (kind === 9 ? /^[0-9a-f]{8}$/ : /^[0-9a-f]{16}$/).test(
              value.ieee754_bits,
            );
    }
    case 11: {
      return typeof value === 'string';
    }
    case 12: {
      return isCanonicalBinary(value);
    }
    default: {
      return false;
    }
  }
}

function validId(id: number) {
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647;
}
function bounded(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 4_294_967_295;
}
function validateSample(entry: MonitorSample) {
  if (
    !entry ||
    !validId(entry.point_id) ||
    typeof entry.point_key !== 'string' ||
    !entry.point_key ||
    !validValue(entry) ||
    !['freshness', 'observation', 'sourceGap'].includes(entry.update_kind) ||
    (entry.update_kind === 'sourceGap' && entry.freshness !== 'stale') ||
    !['current', 'recovering', 'stale', 'unknown'].includes(entry.freshness) ||
    !entry.source_quality ||
    !qualityStates.has(entry.source_quality.validity) ||
    !nullableBoolean(entry.source_quality.test) ||
    !rawQuality(entry.source_quality.raw) ||
    !validClock(entry.time_quality) ||
    !timeStates.has(entry.source_time_status) ||
    !(entry.source_time === null || validStreamTime(entry.source_time)) ||
    !(entry.received_time === null || validStreamTime(entry.received_time)) ||
    !validStreamTime(entry.state_changed_at) ||
    !validDataTime(entry.data_time) ||
    !(
      entry.protocol_time === null ||
      (entry.protocol_time &&
        ['datasetStateChanged', 'reportCreated', 'upstreamServer'].includes(
          entry.protocol_time.kind,
        ) &&
        validStreamTime(entry.protocol_time.time))
    ) ||
    !entry.origin ||
    !(
      entry.origin.source_id === null ||
      typeof entry.origin.source_id === 'string'
    ) ||
    !decimalEpoch(entry.origin.source_epoch) ||
    !decimalEpoch(entry.origin.config_epoch) ||
    !decimalEpoch(entry.origin.session_epoch)
  )
    throw new Error('Malformed monitor sample');
}

type Fragment = Extract<WsMonitorView, { type: 'fragment' }>;
type Selection = Extract<MonitorRequest, { type: 'subscribe' }>['selection'];
type ChangeScope = MonitorChange['scope'];
const scopes: ChangeScope[] = ['telemetry', 'client', 'shared', 'server'];
const slotPage = 256;
const maxTransferMs = 120_000;
const maxIdleMs = 30_000;
const maxParts = 4096;
const maxBytes = 320 * 1024 * 1024;

export function validateWindow(
  window: MonitorWindow,
  selection: Selection,
  channelId?: number,
) {
  if (
    !validId(window.device_id) ||
    !validId(window.channel_id) ||
    (channelId !== undefined && window.channel_id !== channelId) ||
    !bounded(window.matched) ||
    !bounded(window.selected) ||
    window.selected > window.matched ||
    parseDecimalU64(window.activation_generation, 'activation') === 0n
  )
    throw new Error('Invalid device projection');
  switch (selection.kind) {
    case 'all': {
      if (window.selected !== window.matched)
        throw new Error('Incomplete device selection');
      break;
    }
    case 'page': {
      if (
        window.selected !==
        Math.min(
          selection.limit,
          Math.max(0, window.matched - selection.offset),
        )
      )
        throw new Error('Unexpected server window');
      break;
    }
    case 'points': {
      if (
        window.selected !== selection.point_ids.length ||
        window.selected !== window.matched
      )
        throw new Error('Missing point identities');
      break;
    }
  }
}

function retained(sample: MonitorSample) {
  // Account for parsed structures and variable data, not just the UTF-8 wire length.
  const quality = sample.source_quality.raw;
  const clock = sample.time_quality?.raw;
  const text =
    (typeof sample.value === 'string' ? sample.value.length : 0) +
    sample.point_key.length +
    (sample.origin.source_id?.length ?? 0) +
    (quality?.protocol.length ?? 0) +
    (clock?.protocol.length ?? 0);
  return (
    1280 +
    4 * text +
    8 * ((quality?.bytes.length ?? 0) + (clock?.bytes.length ?? 0))
  );
}

interface IdentityIndex {
  ids: Map<number, number>;
  keys: Map<string, number>;
  slots: Map<number, MonitorSample['value_type']>;
}

function emptyIndex(): IdentityIndex {
  return { ids: new Map(), keys: new Map(), slots: new Map() };
}

function sameHeader(a: FragmentHeader, b: FragmentHeader) {
  return (
    a.transfer_id === b.transfer_id &&
    a.subscription_id === b.subscription_id &&
    a.request_id === b.request_id &&
    a.activation_generation === b.activation_generation &&
    a.version === b.version &&
    a.meta.id === b.meta.id &&
    a.meta.channel_id === b.meta.channel_id &&
    a.meta.device_name === b.meta.device_name &&
    a.transfer.kind === b.transfer.kind &&
    (a.transfer.kind !== 'delta' ||
      (b.transfer.kind === 'delta' &&
        a.transfer.base_version === b.transfer.base_version)) &&
    a.last_update === b.last_update &&
    scopes.every((scope) => a.totals[scope] === b.totals[scope])
  );
}

interface Pending {
  head: FragmentHeader;
  offset: number;
  part: number;
  lastSlot: number;
  totals: MonitorCounts;
  started: number;
  touched: number;
  pages: Map<number, ReadonlyMap<number, MonitorEntry>>;
  changed: Map<number, Map<number, MonitorEntry>>;
  additions: IdentityIndex;
  count: number;
  observedCount: number;
  retainedBytes: number;
  newBytes: number;
}

function begin(
  header: FragmentHeader,
  prior: MonitorDeviceSnapshot | undefined,
  window: MonitorWindow,
): Pending {
  const { meta, transfer, totals } = header;
  const target = parseDecimalU64(header.version, 'target');
  if (
    header.part !== 0 ||
    header.offset !== 0 ||
    !validStreamId(header.transfer_id) ||
    meta.channel_id !== window.channel_id ||
    header.activation_generation !== window.activation_generation ||
    typeof meta.device_name !== 'string' ||
    (header.last_update !== null && !validStreamTime(header.last_update)) ||
    scopes.some((key) => !bounded(totals[key])) ||
    scopes.reduce((n, k) => n + totals[k], 0) > window.selected ||
    (prior &&
      (target <= BigInt(prior.version) ||
        prior.activationGeneration !== header.activation_generation ||
        prior.transferId === header.transfer_id))
  ) {
    throw new Error('Invalid or regressing monitor version');
  }
  const delta = transfer.kind === 'delta';
  if (
    delta
      ? !prior || transfer.base_version !== prior.version
      : transfer.kind !== 'snapshot'
  ) {
    throw new Error('Invalid monitor base');
  }
  const base = delta ? prior : undefined;
  const now = performance.now();
  return {
    head: header,
    started: now,
    touched: now,
    offset: 0,
    part: 0,
    lastSlot: -1,
    totals: { telemetry: 0, shared: 0, client: 0, server: 0 },
    pages: new Map(base?.pages),
    changed: new Map(),
    additions: emptyIndex(),
    count: base?.count ?? 0,
    observedCount: base?.observedCount ?? 0,
    retainedBytes: base?.retainedBytes ?? 0,
    newBytes: 0,
  };
}
function append(
  stage: Pending,
  change: MonitorChange,
  index: IdentityIndex | undefined,
  selection: Selection,
  window: MonitorWindow,
) {
  const { scope, slot } = change;
  if (
    !bounded(slot) ||
    slot <= stage.lastSlot ||
    !scopes.includes(scope) ||
    (selection.kind === 'all' && slot >= window.matched) ||
    (selection.kind === 'page' &&
      ((selection.scope && selection.scope !== scope) ||
        (!selection.scope &&
          !selection.query.trim() &&
          (slot < selection.offset ||
            slot >= selection.offset + window.selected)))) ||
    ++stage.totals[scope] > stage.head.totals[scope]
  )
    throw new Error('Invalid slot, range or scope coverage');
  stage.lastSlot = slot;
  const page = Math.floor(slot / slotPage);
  let entries = stage.changed.get(page);
  if (!entries) {
    entries = new Map(stage.pages.get(page));
    stage.changed.set(page, entries);
    stage.pages.set(page, entries);
  }
  const old = entries.get(slot);
  if (old) {
    stage.retainedBytes -= old.bytes;
    stage.count--;
    if (old.sample.received_time !== null) stage.observedCount--;
  }
  if (change.op === 'upsert') {
    const { sample } = change;
    validateSample(sample);
    const identity = `${scope}/${sample.point_key}`;
    const oldId = index?.ids.get(sample.point_id);
    const oldKey = index?.keys.get(identity);
    const knownType = index?.slots.get(slot);
    if (
      (knownType !== null &&
        knownType !== undefined &&
        sample.value_type !== null &&
        sample.value_type !== knownType) ||
      (selection.kind === 'page' &&
        !sample.point_key
          .toLowerCase()
          .includes(selection.query.trim().toLowerCase())) ||
      (index?.slots.has(slot) && (oldId !== slot || oldKey !== slot)) ||
      (old &&
        (scope !== old.scope ||
          sample.point_key !== old.sample.point_key ||
          sample.point_id !== old.sample.point_id)) ||
      (oldId !== undefined && oldId !== slot) ||
      (oldKey !== undefined && oldKey !== slot) ||
      (selection.kind === 'points' &&
        !selection.point_ids.includes(sample.point_id)) ||
      stage.additions.ids.has(sample.point_id) ||
      stage.additions.keys.has(identity)
    )
      throw new Error('Point identity conflict');
    if (oldId === undefined) {
      if (
        (index?.slots.size ?? 0) + stage.additions.ids.size >=
        window.selected
      )
        throw new Error('Unexpected point identity count');
      stage.additions.ids.set(sample.point_id, slot);
      stage.additions.keys.set(identity, slot);
    }
    if (knownType === null || knownType === undefined)
      stage.additions.slots.set(slot, sample.value_type);
    const bytes = retained(sample);
    entries.set(slot, { sample, scope, bytes });
    stage.retainedBytes += bytes;
    stage.newBytes += bytes;
    stage.count++;
    if (sample.received_time !== null) stage.observedCount++;
  } else if (
    change.op === 'remove' &&
    stage.head.transfer.kind === 'delta' &&
    old &&
    old.scope === scope &&
    old.sample.point_id === change.point_id &&
    old.sample.point_key === change.point_key
  ) {
    entries.delete(slot);
  } else throw new Error('Unknown removal');
  if (stage.count > window.selected)
    throw new Error('Unexpected point population');
}

/** Private staging is retired as a unit on any failure. Published maps and
 * untouched pages are immutable, including during sparse catch-up. */
export class MonitorProjection {
  readonly id: string;
  readonly windows = new Map<number, MonitorWindow>();
  get awaitingBaseline() {
    return this.unappliedSince.size > 0;
  }
  get catchingUp() {
    return this.pending.size > 0;
  }

  // Keep only the boundary needed to recognize an in-flight fragment.
  // Withdrawn devices can expire between snapshots, without a pending head.
  private readonly expired = new Map<
    number,
    Pick<Pending, 'head' | 'offset' | 'part'> | { floor: bigint | undefined }
  >();
  private readonly identities = new Map<number, IdentityIndex>();
  private readonly pending = new Map<number, Pending>();
  private readonly recent = new Set<string>();
  private readonly selection: Selection;

  private readonly stopped = new Map<number, string>();
  // One window per granted device, including periods without a usable cut.
  private readonly unappliedSince = new Map<number, number>();
  private readonly withdrawn = new Map<number, bigint>();

  constructor(
    subscription: Extract<WsMonitorView, { type: 'subscribed' }>,
    devices: number[],
    selection: Selection,
    channel?: number,
  ) {
    this.id = subscription.subscription_id;
    this.selection = selection;
    if (
      !validStreamId(this.id) ||
      !Array.isArray(subscription.devices) ||
      subscription.devices.length !== devices.length
    )
      throw new Error('Invalid monitor subscription');
    const remaining = new Set(devices);
    const granted = performance.now();
    for (const window of subscription.devices) {
      validateWindow(window, selection, channel);
      if (!remaining.delete(window.device_id))
        throw new Error('Unexpected device');
      this.windows.set(window.device_id, window);
      this.unappliedSince.set(window.device_id, granted);
    }
  }

  accept(
    messages: Fragment[],
    previous: ReadonlyMap<number, MonitorDeviceSnapshot>,
  ) {
    const receipts: StreamReceipt[] = [];
    const completed: Pending[] = [];
    const devices = new Set<number>();
    const transfers = new Set<string>();
    let late = false;
    let total = 0;
    for (const view of previous.values()) total += view.retainedBytes;
    for (const stage of this.pending.values()) total += stage.newBytes;
    for (const { header, changes, boundary } of messages) {
      const id = header.meta.id;
      const window = this.windows.get(id);
      const expired = this.expired.get(id);
      if (
        !window ||
        (this.stopped.has(id) && !expired) ||
        devices.has(id) ||
        transfers.has(header.transfer_id) ||
        header.subscription_id !== this.id ||
        !Array.isArray(changes) ||
        !['last', 'more'].includes(boundary) ||
        (changes.length === 0 &&
          (boundary !== 'last' ||
            header.part !== 0 ||
            header.transfer.kind !== 'snapshot'))
      ) {
        throw new Error('Invalid fragment envelope');
      }
      devices.add(id);
      transfers.add(header.transfer_id);
      if (expired) {
        late = true;
        if ('head' in expired) {
          if (
            header.part !== expired.part ||
            header.offset !== expired.offset ||
            !sameHeader(expired.head, header)
          )
            throw new Error('Unexpected fragment after device expiry');
          continue;
        }
        if (header.transfer.kind !== 'snapshot')
          throw new Error('Expected a recovery snapshot after device expiry');
      }
      let stage = this.pending.get(id);
      if (!stage) {
        if (this.recent.has(header.transfer_id))
          throw new Error('Reused monitor transfer');
        if (this.pending.size >= 4) throw new StreamLimitError();
        for (const other of this.pending.values())
          if (other.head.transfer_id === header.transfer_id)
            throw new Error('Transfer already bound');
        const floor = expired ? expired.floor : this.withdrawn.get(id);
        if (
          floor !== undefined &&
          (header.transfer.kind !== 'snapshot' ||
            parseDecimalU64(header.version, 'target') <= floor)
        )
          throw new Error('Invalid recovery snapshot');
        const prior = previous.get(id);
        // The healthy view carried over a local renewal is a display
        // reference only. A fresh grant must supply its own full snapshot.
        const carried = prior && !this.identities.has(id);
        if (
          carried &&
          (header.transfer.kind !== 'snapshot' ||
            prior.transferId === header.transfer_id ||
            prior.activationGeneration !== header.activation_generation ||
            parseDecimalU64(header.version, 'target') < BigInt(prior.version))
        )
          throw new Error('Invalid renewed baseline');
        stage = begin(header, carried ? undefined : prior, window);
        if (!expired) {
          if (!this.unappliedSince.has(id))
            this.unappliedSince.set(id, stage.started);
          this.pending.set(id, stage);
        }
      }
      if (
        stage.part !== header.part ||
        stage.offset !== header.offset ||
        !sameHeader(stage.head, header)
      )
        throw new Error('Missing or conflicting fragment');
      if (stage.part >= maxParts) throw new StreamLimitError();
      const index = this.identities.get(id);
      const before = stage.newBytes;
      for (const change of changes)
        append(stage, change, index, this.selection, window);
      total += stage.newBytes - before;
      if (total > maxBytes) throw new StreamLimitError();
      stage.offset += changes.length;
      stage.touched = performance.now();
      stage.part++;
      const complete = scopes.every(
        (scope) => stage.totals[scope] === header.totals[scope],
      );
      if ((boundary === 'last') !== complete)
        throw new Error('Inconsistent terminal coverage');
      if (expired) continue;
      if (complete) completed.push(stage);
      receipts.push({
        part: header.part,
        state: complete ? 'applied' : 'staged',
        transfer_id: header.transfer_id,
      });
    }
    // One batch owns one receipt. No member can become visible if
    // another member was retired while the batch was on the wire.
    if (late) return null;
    const snapshots = completed.length > 0 ? new Map(previous) : undefined;
    for (const stage of completed) {
      const { meta, activation_generation, version, last_update, transfer_id } =
        stage.head;
      const existing = this.identities.get(meta.id);
      // Replacing a snapshot may remove values, never the generation's identity bindings.
      if (existing) {
        for (const [key, slot] of stage.additions.keys)
          existing.keys.set(key, slot);
        for (const [key, slot] of stage.additions.ids)
          existing.ids.set(key, slot);
        for (const [slot, type] of stage.additions.slots)
          existing.slots.set(slot, type);
      } else {
        this.identities.set(meta.id, stage.additions);
      }
      this.pending.delete(meta.id);
      this.unappliedSince.delete(meta.id);
      this.withdrawn.delete(meta.id);
      this.rememberTransfer(transfer_id);
      snapshots?.set(meta.id, {
        deviceId: meta.id,
        deviceName: meta.device_name,
        channelId: meta.channel_id,
        activationGeneration: activation_generation,
        version,
        lastUpdate: last_update,
        transferId: transfer_id,
        pages: stage.pages,
        count: stage.count,
        observedCount: stage.observedCount,
        retainedBytes: stage.retainedBytes,
      });
    }
    return { receipts, snapshots };
  }

  active(deviceId: number) {
    return this.windows.has(deviceId) && !this.stopped.has(deviceId);
  }

  /** Return true only when a notice changes the visible selection. */
  deviceFailure(
    message: Extract<WsMonitorView, { type: 'device_error' }>,
    applied: string | undefined,
  ): boolean {
    const { code, device_id: id } = message;
    const window = this.windows.get(id);
    if (
      !window ||
      message.subscription_id !== this.id ||
      window.activation_generation !== message.activation_generation ||
      ![
        'coverage_gap',
        'item_too_large',
        'transfer_expired',
        'transfer_limit',
      ].includes(code)
    )
      throw new Error('Invalid device failure notice');

    const stopped = this.stopped.get(id);
    if (stopped !== undefined) {
      const expired = this.expired.get(id);
      // The local clock can expire a staged cut before a previously sent
      // withdrawal arrives. Retain only the version floor for any subsequent
      // in-flight recovery. Never reopen the window or invalidate a sibling ACK.
      if (expired && code === 'coverage_gap') {
        if ('head' in expired) {
          this.rememberTransfer(expired.head.transfer_id);
          this.expired.set(id, {
            floor: parseDecimalU64(expired.head.version, 'lost version'),
          });
        }
        return false;
      }
      if (stopped !== code)
        throw new Error('Conflicting terminal device notice');
      // Once the peer has confirmed the terminal state, no earlier notice
      // or fragment can legitimately follow it on this ordered connection.
      this.expired.delete(id);
      return false;
    }
    if (code === 'coverage_gap') {
      const pending = this.pending.get(id);
      if (!pending && applied === undefined && this.withdrawn.has(id))
        return false;
      if (!this.unappliedSince.has(id))
        this.unappliedSince.set(id, performance.now());
      const prior = pending?.head.version ?? applied;
      if (prior !== undefined)
        this.withdrawn.set(id, parseDecimalU64(prior, 'lost version'));
      if (pending) {
        this.rememberTransfer(pending.head.transfer_id);
        this.pending.delete(id);
      }
    } else {
      this.retire(id, code);
    }
    return true;
  }

  expire() {
    const now = performance.now();
    const expired: number[] = [];
    for (const [deviceId, since] of this.unappliedSince) {
      const stage = this.pending.get(deviceId);
      if (
        now - since >= maxTransferMs ||
        (stage && now - stage.touched >= maxIdleMs)
      ) {
        this.expired.set(
          deviceId,
          stage
            ? { head: stage.head, part: stage.part, offset: stage.offset }
            : { floor: this.withdrawn.get(deviceId) },
        );
        this.retire(deviceId, 'transfer_expired');
        expired.push(deviceId);
      }
    }
    return expired;
  }

  private rememberTransfer(transfer: string) {
    this.recent.add(transfer);
    if (this.recent.size > 128) {
      const oldest = this.recent.values().next();
      if (!oldest.done) this.recent.delete(oldest.value);
    }
  }

  private retire(id: number, reason: string) {
    this.stopped.set(id, reason);
    this.unappliedSince.delete(id);
    this.withdrawn.delete(id);
    this.pending.delete(id);
    this.identities.delete(id);
  }
}
