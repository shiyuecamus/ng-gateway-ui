import type { InjectionKey, ShallowRef } from 'vue';

import type { CommissioningChangeRequest } from '#/api/generated/commissioning-change-request';
import type { CommissioningChangeView } from '#/api/generated/commissioning-change-view';
import type {
  CommissioningDraftView,
  SourceView,
} from '#/api/generated/commissioning-draft-view';
import type { CommissioningOperationRequest } from '#/api/generated/commissioning-operation-request';
import type { CommissioningOperationView } from '#/api/generated/commissioning-operation-view';
import type { CommissioningOptionsView } from '#/api/generated/commissioning-options-view';
import type { CommissioningReviewView } from '#/api/generated/commissioning-review-view';
import type { PointDetailView } from '#/api/generated/point-detail-view';

import { inject } from 'vue';

import { $t } from '@vben/locales';

import { z } from '#/adapter/form';

const nonzeroId = z
  .string()
  .uuid()
  .refine((value) => value !== '00000000-0000-0000-0000-000000000000');
export const positiveRevision = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n);

/** Recover only the exact previously acknowledged command, never application or driver settings. */
export const savedConfirmation = z
  .object({
    change_id: nonzeroId,
    draft_id: nonzeroId,
    draft_rev: positiveRevision,
    preview_id: nonzeroId,
    preview_digest: z.string().regex(/^[0-9a-f]{64}$/),
    confirmed_reconnect_channels: z
      .array(z.number().int().positive().max(2_147_483_647))
      .max(128)
      .refine((values) =>
        values.every(
          (value, index) => index === 0 || value > (values[index - 1] ?? 0),
        ),
      ),
  })
  .strict();

export type Protocol = CommissioningDraftView['protocol'];
export type Step =
  | 'connection'
  | 'engineering'
  | 'result'
  | 'review'
  | 'selection'
  | 'sources';

export const titles: Record<Protocol, string> = {
  iec104: 'IEC 60870-5-104',
  iec61850: 'IEC 61850',
  opcua: 'OPC UA',
};
export function family(driver?: string): Protocol | undefined {
  const kind = driver?.split(':')[0];
  if (kind === 'opcua' || kind === 'iec104' || kind === 'iec61850') return kind;
}
export const tr = (key: string, params: Record<string, number | string> = {}) =>
  $t(`page.commissioning.${key}`, params);

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function timestamp(value?: null | string) {
  if (!value) return '—';
  const time = new Date(Number(value));
  return Number.isFinite(time.valueOf()) ? time.toLocaleString() : value;
}

/** Only a typed, pre-commit storage refusal proves a definite rollback. */
export function rejectedForStorage(cause: unknown) {
  const item = object(cause);
  const response = object(item.response);
  const body = object(response.data);
  return (
    Number(response.status ?? item.status) === 413 &&
    body.error === 'EngineeringLimit' &&
    body.resource === 'stored_source_bytes' &&
    typeof body.requested === 'number' &&
    typeof body.maximum === 'number' &&
    body.requested > body.maximum
  );
}

export function summary(cause: unknown) {
  const item = object(cause);
  const response = object(item.response);
  const original = object(response.data);
  if (
    original.error === 'EngineeringLimit' &&
    typeof original.resource === 'string' &&
    typeof original.maximum === 'number' &&
    typeof original.requested === 'number'
  ) {
    const known = [
      'draft_sources',
      'draft_candidates',
      'stored_source_bytes',
      'project_row_bytes',
      'project_bytes',
      'workbook_bytes',
      'publication_work',
      'publication_bytes',
    ];
    const category = known.includes(original.resource)
      ? tr(`quota.${original.resource}`)
      : original.resource;
    const message = tr('exceeded', {
      category,
      requested: original.requested.toLocaleString(),
      maximum: original.maximum.toLocaleString(),
    });
    return rejectedForStorage(cause)
      ? [message, tr('capacity.recover')].join(' ')
      : message;
  }
  if (original.error === 'ConfigurationUnchanged')
    return tr('configurationUnchanged');
  if (original.error === 'EngineeringCapacity') {
    if (original.resource === 'onboarding_sessions') return tr('setupFull');
    if (original.resource === 'quick_previews') return tr('previewFull');
    if (original.resource === 'native_model_bytes') return tr('modelFull');
    return tr('noCapacity', { resource: String(original.message) });
  }
  const message = original.message ?? original.error ?? item.message;
  const reason =
    typeof message === 'string' ? message.slice(0, 800) : tr('failed');
  return response.status === 409 || item.status === 409
    ? `${tr('stale')} · ${reason}`
    : reason;
}

export function released(task: CommissioningOperationView | null) {
  return (
    !task ||
    ['cancelled', 'completed', 'expired', 'failed', 'partial'].includes(
      task.phase,
    )
  );
}

export type Command = Omit<
  Exclude<CommissioningOperationRequest, unknown[]>,
  'draft_id' | 'expected_draft_rev'
>;
export interface Session {
  draft: Readonly<ShallowRef<CommissioningDraftView>>;
  options: CommissioningOptionsView;
  task: Readonly<ShallowRef<CommissioningOperationView | null>>;
  busy: Readonly<ShallowRef<boolean>>;
  command: (input: Command) => Promise<void>;
  locked: Readonly<ShallowRef<boolean>>;
  active: Readonly<ShallowRef<boolean>>;
  source: Readonly<ShallowRef<SourceView | undefined>>;
  review: Readonly<ShallowRef<CommissioningReviewView | null>>;
  result: Readonly<ShallowRef<CommissioningChangeView | null>>;
  deviceRef: ShallowRef<string>;
  intent: Readonly<ShallowRef<CommissioningChangeRequest | null>>;
  run: <T>(operation: () => Promise<T>) => Promise<T | undefined>;
  report: (error: unknown) => void;
  refresh: () => Promise<CommissioningDraftView>;
  go: (step: Step) => void;
  inspect: (source: string, ordinal?: number) => void;
  openAsset: (digest: string) => void;
  progress: (task: CommissioningOperationView) => void;
  preview: () => Promise<void>;
  publish: () => Promise<void>;
  reloadResult: (id: string) => Promise<void>;
}
/** Both the draft outcome and the quick editor may own one verification panel. */
export type VerificationHost = Pick<
  Session,
  'busy' | 'reloadResult' | 'report' | 'run'
>;

export const sessionKey: InjectionKey<Session> = Symbol(
  'Commissioning workspace',
);
export function useSession() {
  const session = inject(sessionKey);
  if (!session) throw new Error('Missing commissioning workspace');
  return session;
}

/** Display labels may repeat. Actions always identify the actual stored point. */
export function pointIdentity(
  point: Pick<PointDetailView, 'id' | 'key' | 'name'>,
) {
  return `${point.name} · ${point.key} · #${point.id}`;
}
