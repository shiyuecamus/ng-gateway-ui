<script setup lang="ts">
import type { VerificationHost } from '../../../commissioning/workspace';
import type { ChangeRequest } from './edits';

import type { CommissioningChangeView } from '#/api/generated/commissioning-change-view';
import type { CommissioningEditView } from '#/api/generated/commissioning-edit-view';

import {
  computed,
  onBeforeUnmount,
  onDeactivated,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { useUserStore } from '@vben/stores';

import { useNow } from '@vueuse/core';
import {
  Alert,
  Button,
  Checkbox,
  message,
  Modal,
  Popconfirm,
  Spin,
  Tag,
} from 'ant-design-vue';

import { z } from '#/adapter/form';
import { commissioning } from '#/api/core/commissioning';
import { requestId } from '#/shared/request-id';

import PublicationSpace from '../../../commissioning/publication-space.vue';
import Verification from '../../../commissioning/verification.vue';
import {
  object,
  positiveRevision,
  rejectedForStorage,
  savedConfirmation,
  summary,
  timestamp,
  tr,
} from '../../../commissioning/workspace';

const emit = defineEmits<{ applied: [] }>();
const user = useUserStore();
const account = computed(() => user.userInfo?.id);
const active = shallowRef<ChangeRequest>();
const preview = shallowRef<CommissioningEditView>();
const channelId = z.number().int().positive().max(2_147_483_647);
const recovery = z
  .object({
    request: savedConfirmation,
    targets: z
      .array(
        z.object({ channel: channelId, revision: positiveRevision }).strict(),
      )
      .min(1)
      .max(128)
      .refine((rows) =>
        rows.every(
          (item, index) =>
            index === 0 || item.channel > (rows[index - 1]?.channel ?? 0),
        ),
      ),
    expires: positiveRevision,
  })
  .strict()
  .refine((value) =>
    value.request.confirmed_reconnect_channels.every((id) =>
      value.targets.some((row) => row.channel === id),
    ),
  );
/** Kept only in this form. An attempted confirmation is never discardable. */
let discardable: string | undefined;
type Recovery = ReturnType<typeof recovery.parse>;
const pending = shallowRef<Recovery>();
const missing = ref(false);
const reply = shallowRef<CommissioningChangeView>();
const busy = ref(false);
const accepted = ref(false);
const problem = ref('');
const now = useNow({ interval: 1000 });
const waiting = computed(() => pending.value?.request.change_id);
const canRetry = computed(
  () =>
    missing.value &&
    pending.value &&
    Number(pending.value.expires) > now.value.valueOf(),
);
const recoveryDetails = computed(() => {
  const current = pending.value;
  if (!current) return '';
  const impact = current.request.confirmed_reconnect_channels;
  return (
    current.targets
      .map((row) =>
        tr('recoverScope', { id: row.channel, revision: row.revision }),
      )
      .join(' · ') +
    (impact.length > 0
      ? ` ${tr('approveDisconnect', { ids: impact.join(', ') })}`
      : '')
  );
});
const notice = ref('');
const expired = computed(
  () =>
    !!preview.value && Number(preview.value.expires_ms) <= now.value.valueOf(),
);
const entities = ['devices', 'points', 'actions'] as const;
const storage = (id: unknown) => `ng-management-confirmation:${String(id)}`;
let epoch = 0;
let settle:
  | ((receipt: CommissioningChangeView | undefined) => void)
  | undefined;
let disposed = false;

function reset() {
  epoch++;
  const result = reply.value;
  const done = settle;
  settle = undefined;
  active.value = undefined;
  preview.value = undefined;
  discardable = undefined;
  reply.value = undefined;
  busy.value = false;
  problem.value = '';
  accepted.value = false;
  done?.(result);
}
function retire() {
  reset();
  notice.value = '';
}
watch(
  account,
  (id) => {
    retire();
    pending.value = undefined;
    missing.value = false;
    if (!id) return;
    try {
      const record = sessionStorage.getItem(storage(id));
      if (record) {
        pending.value = recovery.parse(JSON.parse(record));
        void lookup();
      }
    } catch (error) {
      notice.value = tr('recoveryInvalid');
      message.warning(notice.value);
      console.warn(
        'Cannot read the saved confirmation',
        error instanceof Error ? error.name : 'invalid',
      );
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  disposed = true;
  retire();
});
onDeactivated(retire);

async function open(
  change: ChangeRequest,
): Promise<CommissioningChangeView | undefined> {
  if (disposed || !account.value || busy.value || active.value) return;
  if (waiting.value) {
    message.warning(tr('lookupFirst'));
    return;
  }
  const token = ++epoch;
  const scope = change.original;
  const expected =
    scope === 'new'
      ? 'new'
      : scope.map((row) => `${row.channel}@${row.revision}`).join(',');
  if (
    scope !== 'new' &&
    (scope.length > 128 ||
      scope.some(
        (row, index) =>
          !channelId.safeParse(row.channel).success ||
          !positiveRevision.safeParse(row.revision).success ||
          (index > 0 && row.channel <= (scope[index - 1]?.channel ?? 0)),
      ))
  ) {
    message.warning(tr('stale'));
    return;
  }
  active.value = change;
  busy.value = true;
  try {
    const request = requestId();
    const result = await change.prepare({ expected, request_id: request });
    if (epoch !== token) return;
    const seen = result.channels
      .map((row) =>
        row.expected === null ? 'new' : `${row.channel_id}@${row.expected}`,
      )
      .join(',');
    if (
      seen !== expected ||
      !result.channels.every(
        (row, index) =>
          channelId.safeParse(row.channel_id).success &&
          positiveRevision.safeParse(row.target).success &&
          (index === 0 ||
            row.channel_id > (result.channels[index - 1]?.channel_id ?? 0)),
      )
    ) {
      throw new Error(tr('stale'));
    }
    discardable = request;
    preview.value = result;
  } catch (error) {
    if (epoch === token) problem.value = summary(error);
  } finally {
    if (epoch === token) busy.value = false;
  }
  if (epoch !== token) return;
  return new Promise((resolve) => {
    settle = resolve;
  });
}

function release() {
  sessionStorage.removeItem(storage(account.value));
  pending.value = undefined;
  missing.value = false;
  notice.value = '';
}

function sameTargets(
  result: CommissioningChangeView,
  targets: Recovery['targets'],
) {
  return (
    result.channels.length === targets.length &&
    result.channels.every((channel, index) => {
      const expected = targets[index];
      return (
        expected?.channel === channel.channel_id &&
        expected.revision === channel.target_revision
      );
    })
  );
}

function receive(result: CommissioningChangeView) {
  const saved = pending.value;
  if (
    !saved ||
    result.change_id !== saved.request.change_id ||
    result.draft_id !== saved.request.draft_id ||
    result.draft_rev !== saved.request.draft_rev ||
    !sameTargets(result, saved.targets)
  ) {
    throw new Error(tr('stale'));
  }
  release();
  reply.value = result;
  problem.value = '';
  emit('applied');
}

const verificationHost: VerificationHost = {
  busy,
  report(error) {
    if (reply.value && !disposed) problem.value = summary(error);
  },
  async run<T>(operation: () => Promise<T>) {
    if (busy.value || disposed || !reply.value) return;
    const token = epoch;
    busy.value = true;
    problem.value = '';
    try {
      return await operation();
    } catch (error) {
      if (token === epoch) problem.value = summary(error);
    } finally {
      if (token === epoch) busy.value = false;
    }
  },
  async reloadResult(id: string) {
    const saved = reply.value;
    if (!saved || saved.change_id !== id) return;
    const response = await commissioning.result(id);
    if (reply.value !== saved) return;
    const targets = saved.channels.map((row) => ({
      channel: row.channel_id,
      revision: row.target_revision,
    }));
    if (
      response.change_id !== id ||
      response.draft_id !== saved.draft_id ||
      response.draft_rev !== saved.draft_rev ||
      !sameTargets(response, targets)
    )
      throw new Error(tr('stale'));
    reply.value = response;
  },
};

function statusOf(error: unknown) {
  const item = object(error);
  return Number(object(item.response).status ?? item.status);
}

async function lookup() {
  const id = waiting.value;
  if (!id || busy.value || !account.value) return;
  const token = epoch;
  busy.value = true;
  notice.value = '';
  missing.value = false;
  try {
    const result = await commissioning.result(id);
    if (epoch === token) receive(result);
  } catch (error) {
    if (epoch !== token) return;
    missing.value = statusOf(error) === 404;
    notice.value = missing.value ? tr('changeNotFound') : summary(error);
  } finally {
    if (epoch === token) busy.value = false;
  }
}

async function send(saved: Recovery) {
  if (busy.value || !account.value || reply.value) return;
  const token = epoch;
  const stagedRequest = discardable;
  busy.value = true;
  notice.value = '';
  missing.value = false;
  try {
    // Only a successful local record permits an uncertain outbound confirmation.
    sessionStorage.setItem(storage(account.value), JSON.stringify(saved));
    pending.value = saved;
    discardable = undefined;
    const result = await commissioning.submit(saved.request);
    if (epoch === token) receive(result);
  } catch (error) {
    if (epoch !== token) return;
    if ([400, 403, 404, 409, 413, 422].includes(statusOf(error))) {
      release();
      // A capacity refusal rolled back this first submission. Its preview
      // still belongs to this form. Never infer that on an uncertain retry.
      if (stagedRequest && rejectedForStorage(error))
        discardable = stagedRequest;
    }
    if (active.value) problem.value = summary(error);
    else if (pending.value) notice.value = summary(error);
    else message.error(summary(error));
  } finally {
    if (epoch === token) busy.value = false;
  }
}

async function publish() {
  const reviewed = preview.value;
  if (
    !reviewed ||
    !reviewed.storage.fits ||
    reviewed.channels.length === 0 ||
    busy.value ||
    !account.value ||
    problem.value ||
    reply.value ||
    pending.value ||
    expired.value ||
    (reviewed.reconnect_channels.length > 0 && !accepted.value)
  )
    return;
  const saved = recovery.safeParse({
    request: {
      change_id: requestId(),
      draft_id: reviewed.draft_id,
      draft_rev: reviewed.draft_rev,
      preview_id: reviewed.preview_id,
      preview_digest: reviewed.preview_digest,
      confirmed_reconnect_channels: reviewed.reconnect_channels,
    },
    targets: reviewed.channels.map((row) => ({
      channel: row.channel_id,
      revision: row.target,
    })),
    expires: reviewed.expires_ms,
  });
  if (!saved.success) {
    problem.value = tr('stale');
    return;
  }
  await send(saved.data);
}

async function retry() {
  const saved = pending.value;
  if (
    !saved ||
    !missing.value ||
    Number(saved.expires) <= Date.now() ||
    busy.value
  )
    return;
  await send(saved);
}

function clearExpired() {
  if (
    !missing.value ||
    !pending.value ||
    Number(pending.value.expires) > Date.now() ||
    busy.value
  )
    return;
  release();
  reset();
}

async function close() {
  if (busy.value) return;
  const review = preview.value;
  const original = discardable;
  if (!review || !original || pending.value || reply.value) {
    reset();
    return;
  }
  const token = epoch;
  busy.value = true;
  try {
    await commissioning.discard(review.draft_id, review.preview_id, original);
  } catch (error) {
    // A lost cancellation never triggers an automatic retry or a publication.
    if (token === epoch && statusOf(error) !== 404)
      message.warning(
        tr('discardLater', { time: timestamp(review.expires_ms) }),
      );
  } finally {
    if (token === epoch) reset();
  }
}
defineExpose({ open });
</script>

<template>
  <Alert
    v-if="waiting && !active"
    data-testid="pending-edit"
    type="warning"
    class="mb-3"
    show-icon
    :message="tr('unconfirmedChange')"
  >
    <template #description>
      <code>{{ waiting }}</code>
      <p>{{ recoveryDetails }}</p>
      <p v-if="notice">{{ notice }}</p>
    </template>
    <template #action>
      <div class="flex flex-wrap gap-2">
        <Button :loading="busy" data-testid="lookup-edit" @click="lookup">
          {{ tr('queryChange') }}
        </Button>
        <Popconfirm
          v-if="canRetry"
          :title="tr('retryConfirmed')"
          :description="recoveryDetails"
          :ok-text="tr('retryOriginal')"
          @confirm="retry"
        >
          <Button :disabled="busy" data-testid="retry-edit">
            {{ tr('retryOriginal') }}
          </Button>
        </Popconfirm>
        <Popconfirm
          v-else-if="missing"
          :title="tr('clearExpiredConfirm')"
          @confirm="clearExpired"
        >
          <Button :disabled="busy">{{ tr('clearExpired') }}</Button>
        </Popconfirm>
      </div>
    </template>
  </Alert>
  <Modal
    :open="!!active || !!reply"
    :width="750"
    :title="reply ? tr('editReceipt') : tr('step.review')"
    :mask-closable="false"
    :keyboard="!busy"
    :closable="!busy"
    :z-index="3000"
    @cancel="close"
  >
    <Spin :spinning="busy">
      <div class="min-h-24 space-y-4" data-testid="edit-review">
        <h3 v-if="active" class="break-words text-base font-semibold">
          {{ active.title }}
        </h3>
        <Alert
          v-if="problem"
          type="warning"
          show-icon
          :message="problem"
          data-testid="edit-problem"
        />
        <Alert
          v-if="notice && waiting"
          type="warning"
          show-icon
          :message="notice"
        />
        <Alert
          v-if="waiting && !busy"
          type="warning"
          :message="tr('unconfirmedChange')"
          show-icon
        >
          <template #description>
            <code>{{ waiting }}</code>
          </template>
        </Alert>
        <template v-if="reply">
          <code class="block break-all text-xs" data-testid="edit-change-id">{{
            reply.change_id
          }}</code>
          <section
            v-for="row in reply.channels"
            :key="row.channel_id"
            class="space-y-2 rounded-md border p-3"
          >
            <strong>
              {{ tr('channelNumber', { id: row.channel_id }) }} ·
              {{ tr('versionLabel', { version: row.target_revision }) }}
            </strong>
            <p>
              {{ tr('desired') }} {{ row.desired ?? '—' }} · {{ tr('applied') }}
              {{ row.applied ?? '—' }}
            </p>
            <Alert
              v-if="row.state"
              :type="
                row.state === 'failed'
                  ? 'error'
                  : row.state === 'active' &&
                      row.applied === row.target_revision
                    ? 'success'
                    : 'info'
              "
              show-icon
              :message="$t(`page.southward.channel.activation.${row.state}`)"
              :description="row.diagnostic ?? undefined"
            />
            <Alert v-else type="info" :message="tr('removedChannel')" />
            <Verification
              v-if="
                (reply.evidence === 'samples' ||
                  reply.evidence === 'readback') &&
                row.verification
              "
              :key="`${reply.change_id}-${row.channel_id}`"
              :host="verificationHost"
              :evidence="reply.evidence"
              :channel="row"
              :change-id="reply.change_id"
              :current="
                row.state === 'active' &&
                row.desired === row.target_revision &&
                row.applied === row.target_revision
              "
            />
            <p v-else-if="row.verification" class="text-sm">
              {{ tr(`window.${row.verification.state}`) }} ·
              {{ tr('metric.qualified') }} {{ row.verification.qualified }} /
              {{ row.verification.expected }}
            </p>
            <Button
              v-if="row.state && row.state !== 'disabled'"
              size="small"
              :disabled="busy"
              @click="
                verificationHost.run(() =>
                  verificationHost.reloadResult(reply!.change_id),
                )
              "
            >
              {{ tr('queryChange') }}
            </Button>
          </section>
        </template>
        <template v-else-if="preview && !problem">
          <PublicationSpace :projection="preview.storage" />
          <section
            v-for="row in preview.channels"
            :key="row.channel_id"
            class="rounded-md border p-3"
          >
            <header
              class="mb-3 flex flex-wrap items-center justify-between gap-2"
            >
              <strong class="break-all">
                {{ row.name }} · {{ row.expected ?? '—' }} →
                {{ row.target }}
              </strong>
              <Tag color="blue">
                {{
                  row.activation === 'removed'
                    ? tr('removedChannel')
                    : tr(`activation.${row.activation}`)
                }}
              </Tag>
            </header>
            <table class="w-full text-right text-sm">
              <thead>
                <tr class="text-muted-foreground">
                  <th class="text-left">{{ tr('objectType') }}</th>
                  <th
                    v-for="label in ['added', 'changed', 'removed', 'retained']"
                    :key="label"
                    class="p-2"
                  >
                    {{ tr(`impactColumn.${label}`) }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entity in entities" :key="entity" class="border-t">
                  <th class="text-left">{{ tr(`editEntity.${entity}`) }}</th>
                  <td class="p-2">{{ row[entity].added }}</td>
                  <td class="p-2">{{ row[entity].changed }}</td>
                  <td
                    class="p-2"
                    :class="{ 'text-destructive': row[entity].removed }"
                  >
                    {{ row[entity].removed }}
                  </td>
                  <td class="p-2">{{ row[entity].retained }}</td>
                </tr>
              </tbody>
            </table>
            <p
              v-if="row.verification_points"
              class="mt-2 text-xs text-muted-foreground"
              data-testid="edit-enrollment"
            >
              {{ tr('editVerification', { count: row.verification_points }) }}
            </p>
          </section>
          <div
            v-if="active?.fields?.length"
            class="max-h-48 overflow-auto rounded-md border p-3"
          >
            <div
              v-for="item in active.fields"
              :key="item.name"
              class="grid grid-cols-3 gap-2 break-words py-1 text-xs"
            >
              <strong>
                {{ item.name }}
              </strong>
              <span>
                {{ item.before }}
              </span>
              <span>→ {{ item.after }}</span>
            </div>
          </div>
          <p>
            {{
              tr('editEffect', {
                apps: preview.applications.length,
                targets: preview.control_targets,
                grants: preview.retired_grants,
                feedback: preview.stale_feedback,
              })
            }}
          </p>
          <p v-if="preview.applications.length > 0" class="break-all">
            {{ tr('appIds') }} {{ preview.applications.join(', ') }}
          </p>
          <Alert
            v-if="preview.reconnect_channels.length > 0"
            type="warning"
            show-icon
            :message="tr('connectionImpact')"
          >
            <template #description>
              <Checkbox v-model:checked="accepted" data-testid="edit-reconnect">
                {{
                  tr('approveDisconnect', {
                    ids: preview.reconnect_channels.join(', '),
                  })
                }}
              </Checkbox>
            </template>
          </Alert>
          <p v-if="expired" class="text-destructive">
            {{ tr('reviewExpired') }}
          </p>
          <p v-else class="text-xs text-muted-foreground">
            {{ tr('expires', { time: timestamp(preview.expires_ms) }) }}
          </p>
        </template>
      </div>
    </Spin>
    <template #footer>
      <Button :disabled="busy" data-testid="edit-close" @click="close">
        {{ reply ? tr('finishEdit') : $t('common.cancel') }}
      </Button>
      <Popconfirm
        v-if="waiting && canRetry"
        :title="tr('retryConfirmed')"
        :description="recoveryDetails"
        :ok-text="tr('retryOriginal')"
        @confirm="retry"
      >
        <Button :disabled="busy" data-testid="retry-edit">
          {{ tr('retryOriginal') }}
        </Button>
      </Popconfirm>
      <Button
        v-if="waiting && !reply"
        data-testid="lookup-edit"
        type="primary"
        :loading="busy"
        @click="lookup"
      >
        {{ tr('queryChange') }}
      </Button>
      <Button
        v-else-if="preview && !problem && !reply"
        type="primary"
        :loading="busy"
        :disabled="
          !preview.storage.fits ||
          expired ||
          (preview.reconnect_channels.length > 0 && !accepted)
        "
        data-testid="edit-publish"
        @click="publish"
      >
        {{ tr('publish') }}
      </Button>
    </template>
  </Modal>
</template>
