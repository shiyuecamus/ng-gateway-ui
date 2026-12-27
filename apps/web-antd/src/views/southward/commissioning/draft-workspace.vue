<script setup lang="ts">
import type { Command, Session, Step } from './workspace';

import type { CommissioningChangeRequest } from '#/api/generated/commissioning-change-request';
import type { CommissioningChangeView } from '#/api/generated/commissioning-change-view';
import type { CommissioningDraftView } from '#/api/generated/commissioning-draft-view';
import type { CommissioningOperationView } from '#/api/generated/commissioning-operation-view';
import type { CommissioningOptionsView } from '#/api/generated/commissioning-options-view';
import type { CommissioningReviewView } from '#/api/generated/commissioning-review-view';

import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { IconifyIcon } from '@vben/icons';

import { Alert, Button, Popconfirm, Tag } from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';
import { detachEngineering, stageEngineering } from '#/api/core/engineering';
import { requestId } from '#/shared/request-id';

import { editor } from './iec61850/host';
import {
  rejectedForStorage,
  released,
  savedConfirmation,
  sessionKey,
  summary,
  timestamp,
  titles,
  tr,
} from './workspace';

const props = defineProps<{
  initial: CommissioningDraftView;
  options: CommissioningOptionsView;
}>();
const emit = defineEmits<{ home: [] }>();
const Endpoint = defineAsyncComponent(() => import('./connection.vue'));
const Acquisition = defineAsyncComponent(() => import('./sources.vue'));
const Catalog = defineAsyncComponent(() => import('./candidates.vue'));
const Review = defineAsyncComponent(() => import('./review.vue'));
const Outcome = defineAsyncComponent(() => import('./outcome.vue'));
const Engineering = defineAsyncComponent(
  () => import('./iec61850/engineering.vue'),
);
const route = useRoute();
const router = useRouter();
const draft = shallowRef(props.initial);
const task = shallowRef<CommissioningOperationView | null>(null);
const review = shallowRef<CommissioningReviewView | null>(null);
const result = shallowRef<CommissioningChangeView | null>(null);
const intent = shallowRef<CommissioningChangeRequest | null>(null);
const busy = ref(false);
const pendingSelection = ref(false);
const issue = ref('');
const deviceRef = shallowRef(draft.value.devices[0]?.local_ref ?? '');
const currentId = props.initial.draft_id;
const pendingKey = `commissioning-confirmation:${currentId}`;
const hostname = window.location.host;
const active = computed(
  () =>
    !released(task.value) ||
    (!!draft.value.task_id && draft.value.task_id !== task.value?.task_id),
);
const canEdit = computed(() => props.options.edit && !draft.value.change_id);
const locked = computed(() => busy.value || !canEdit.value || active.value);
const showEngineering = computed(() => draft.value.protocol === 'iec61850');
const steps = computed<Step[]>(() =>
  draft.value.restored_from
    ? ['review', 'result']
    : [
        'connection',
        'sources',
        ...(showEngineering.value ? ['engineering' as const] : []),
        'selection',
        'review',
        'result',
      ],
);
const source = computed(
  () =>
    draft.value.sources.find((row) => row.source_id === route.query.source) ??
    draft.value.sources.at(-1),
);
// The entry step is chosen once. Attaching a source must not tear down its editor.
const resumed = props.initial.sources.at(-1);
const fallbackAsset =
  resumed && ['mms', 'scl'].includes(resumed.kind)
    ? (resumed.asset_digest ?? undefined)
    : undefined;
const asset = computed(() =>
  typeof route.query.asset === 'string' ? route.query.asset : fallbackAsset,
);
const step = computed<Step>(() => {
  if (draft.value.change_id) return 'result';
  if (draft.value.restored_from) return 'review';
  const requested = route.query.step;
  if (steps.value.includes(requested as Step)) return requested as Step;
  if (props.initial.task_id) return 'sources';
  if (props.initial.engineering_source) return 'review';
  if (showEngineering.value && fallbackAsset) return 'engineering';
  if (props.initial.sources.length > 0) return 'selection';
  if (props.initial.channel_id || props.initial.channel) return 'sources';
  return showEngineering.value ? 'engineering' : 'connection';
});
const manualPath = computed(() =>
  draft.value.channel_id
    ? tr('channelNumber', { id: draft.value.channel_id })
    : tr('newChannel'),
);
const label = computed(
  () =>
    draft.value.channel?.name ||
    draft.value.devices[0]?.name ||
    manualPath.value,
);
const currentChange = computed(
  () => draft.value.change_id ?? intent.value?.change_id,
);
const engineeringSeen = ref(false);
const unmounted = new AbortController();
let token = 0;
let readGeneration = 0;
let pollTimer: ReturnType<typeof setTimeout> | undefined;
let resultGeneration = 0;
let currentFetch: AbortController | undefined;
const disposed = () => unmounted.signal.aborted;

function report(cause: unknown) {
  if (!disposed()) issue.value = summary(cause);
}
function navigate(target: Step, extra: Record<string, string> = {}) {
  if (disposed() || pendingSelection.value) return;
  const query = { ...route.query, draft: currentId, step: target, ...extra };
  void router.push({ path: route.path, query });
}
function go(target: Step) {
  navigate(target);
}
function inspect(id: string, ordinal?: number) {
  navigate('selection', {
    source: id,
    ordinal: ordinal ? String(ordinal) : '',
  });
}
function openAsset(digest: string) {
  navigate('engineering', { asset: digest });
}

async function refresh() {
  const generation = ++readGeneration;
  const value = await commissioning.detail(currentId, unmounted.signal);
  if (
    disposed() ||
    generation !== readGeneration ||
    value.draft_id !== currentId
  )
    return draft.value;
  if (value.draft_rev !== draft.value.draft_rev) {
    review.value = null;
    if (!value.change_id && intent.value?.draft_rev !== value.draft_rev) {
      intent.value = null;
      sessionStorage.removeItem(pendingKey);
    }
  }
  draft.value = value;
  if (!value.devices.some((row) => row.local_ref === deviceRef.value))
    deviceRef.value = value.devices[0]?.local_ref ?? '';
  if (value.task_id && value.task_id !== task.value?.task_id)
    observe(value.task_id);
  return value;
}

async function run<T>(operation: () => Promise<T>): Promise<T | undefined> {
  if (disposed() || busy.value) return;
  busy.value = true;
  issue.value = '';
  try {
    return await operation();
  } catch (error) {
    report(error);
    return;
  } finally {
    busy.value = false;
  }
}

/** One polling chain, always checked against the current session, task and command sequence. */
function observe(id: string, delay = 0) {
  clearTimeout(pollTimer);
  const serial = ++token;
  pollTimer = setTimeout(async () => {
    if (disposed() || serial !== token) return;
    try {
      const state = await commissioning.task(id, unmounted.signal);
      if (
        disposed() ||
        serial !== token ||
        state.draft_id !== currentId ||
        state.task_id !== id
      )
        return;
      const previous = task.value;
      task.value = state;
      if (state.draft_rev !== draft.value.draft_rev || released(state)) {
        await refresh();
      }
      if (disposed() || serial !== token) return;
      if (
        state.source_id &&
        state.source_id !== previous?.source_id &&
        draft.value.sources.some((item) => item.source_id === state.source_id)
      ) {
        const row = draft.value.sources.find(
          (item) => item.source_id === state.source_id,
        );
        if (row?.kind === 'mms' && row.asset_digest)
          openAsset(row.asset_digest);
        else inspect(state.source_id);
      }
      if (!released(state))
        observe(id, state.phase === 'connected' ? 1500 : 450);
    } catch (error) {
      if (disposed() || serial !== token) return;
      report(error);
      if (Date.now() < Number(task.value?.expires_ms ?? 0)) observe(id, 2500);
    }
  }, delay);
}

function progress(value: CommissioningOperationView) {
  if (disposed() || value.draft_id !== currentId) return;
  task.value = value;
  observe(value.task_id, 150);
}

async function command(input: Command) {
  const current = task.value;
  if (
    !current ||
    current.phase !== 'connected' ||
    current.draft_rev !== draft.value.draft_rev ||
    !props.options.isolated
  )
    return;
  await run(async () => {
    const state = await commissioning.command(current.task_id, {
      ...input,
      draft_id: currentId,
      expected_draft_rev: current.draft_rev,
    });
    if (!disposed() && state.task_id === current.task_id) progress(state);
  });
}

async function stop() {
  const id = task.value?.task_id ?? draft.value.task_id;
  if (!id) return;
  await run(async () => {
    progress(await commissioning.stop(id));
  });
}

async function preview() {
  if (
    !props.options.publish ||
    pendingSelection.value ||
    busy.value ||
    active.value ||
    draft.value.change_id
  )
    return;
  await run(async () => {
    const pending = intent.value;
    if (pending) {
      const known = await refresh();
      if (known.change_id) {
        await reloadResult(known.change_id);
        return;
      }
    }
    const revision = draft.value.draft_rev;
    const view = await commissioning.review(currentId, {
      expected_draft_rev: revision,
    });
    if (
      disposed() ||
      view.draft_id !== currentId ||
      view.draft_rev !== draft.value.draft_rev
    )
      return;
    // A successful fresh review replaces the server's sole preview under the same draft lease.
    if (pending && view.preview_id !== pending.preview_id) {
      intent.value = null;
      sessionStorage.removeItem(pendingKey);
    }
    review.value = view;
    go('review');
  });
}

async function reloadResult(id: string) {
  const generation = ++resultGeneration;
  currentFetch?.abort();
  const controller = new AbortController();
  currentFetch = controller;
  const row = await commissioning.result(id, controller.signal);
  if (!disposed() && generation === resultGeneration) {
    if (
      row.draft_id !== currentId ||
      row.draft_rev !== draft.value.draft_rev ||
      row.change_id !== id
    )
      throw new Error(tr('stale'));
    result.value = row;
    sessionStorage.removeItem(pendingKey);
    intent.value = null;
    if (!draft.value.change_id) await refresh();
  }
}

async function publish() {
  const accepted = review.value;
  if (
    !accepted?.can_publish ||
    !accepted.storage.fits ||
    Number(accepted.expires_ms) <= Date.now() ||
    active.value ||
    accepted.draft_rev !== draft.value.draft_rev ||
    draft.value.change_id ||
    !props.options.publish
  )
    return;
  await run(async () => {
    const prior = intent.value;
    if (
      prior &&
      (prior.preview_digest !== accepted.preview_digest ||
        prior.preview_id !== accepted.preview_id)
    )
      throw new Error(tr('receiptFirst'));
    const command = prior ?? {
      change_id: requestId(),
      draft_id: currentId,
      draft_rev: accepted.draft_rev,
      preview_id: accepted.preview_id,
      preview_digest: accepted.preview_digest,
      confirmed_reconnect_channels: accepted.reconnect_channels,
    };
    sessionStorage.setItem(pendingKey, JSON.stringify(command));
    intent.value = command;
    const receipt = await commissioning
      .submit(command)
      .catch((error: unknown) => {
        if (
          !prior &&
          !disposed() &&
          intent.value?.change_id === command.change_id &&
          rejectedForStorage(error)
        ) {
          sessionStorage.removeItem(pendingKey);
          intent.value = null;
          review.value = null;
        }
        throw error;
      });
    if (disposed()) return;
    if (
      receipt.change_id !== command.change_id ||
      receipt.draft_id !== currentId ||
      receipt.draft_rev !== command.draft_rev
    )
      throw new Error(tr('stale'));
    result.value = receipt;
    intent.value = null;
    sessionStorage.removeItem(pendingKey);
    await refresh();
    go('result');
  });
}

const session: Session = {
  draft,
  options: props.options,
  task,
  busy,
  command,
  deviceRef,
  source,
  active,
  locked,
  review,
  result,
  intent,
  refresh,
  report,
  run,
  preview,
  publish,
  go,
  inspect,
  progress,
  openAsset,
  reloadResult,
};
provide(sessionKey, session);
provide(editor, {
  draft,
  canEdit,
  busy: locked,
  review: preview,
  async attach(digest, label) {
    if (locked.value) throw new Error(tr('stopFirst'));
    const result = await run(async () => {
      await commissioning.source(currentId, {
        asset_digest: digest,
        expected_draft_rev: draft.value.draft_rev,
        label,
      });
      return refresh();
    });
    if (!result) throw new Error(issue.value || tr('failed'));
  },
  async stage(digest, request, signal) {
    if (locked.value) throw new Error(tr('stopFirst'));
    const staged = await run(async () => {
      const mapped = await stageEngineering(
        digest,
        currentId,
        draft.value.draft_rev,
        request,
        signal,
      );
      await refresh();
      return mapped;
    });
    if (!staged) throw new Error(issue.value || tr('failed'));
    return staged;
  },
});

async function detach() {
  await run(async () => {
    await detachEngineering(currentId, draft.value.draft_rev);
    await refresh();
  });
}
async function close() {
  await run(async () => {
    await commissioning.close(currentId, draft.value.draft_rev);
    emit('home');
  });
}
watch(
  step,
  (value) => {
    if (value === 'engineering') engineeringSeen.value = true;
  },
  { immediate: true },
);

onMounted(() => {
  const original = sessionStorage.getItem(pendingKey);
  if (!original && draft.value.restored_from && !draft.value.change_id)
    void preview();
  if (original && !draft.value.change_id) {
    try {
      const stored = savedConfirmation.parse(JSON.parse(original));
      if (
        stored.draft_id === currentId &&
        stored.draft_rev === draft.value.draft_rev
      )
        intent.value = stored;
    } catch (error) {
      report(error);
    }
  }
  if (currentChange.value && props.options.publish) {
    const id = currentChange.value;
    void run(() => reloadResult(id));
  }
  if (draft.value.task_id) observe(draft.value.task_id);
});
onBeforeUnmount(() => {
  unmounted.abort();
  currentFetch?.abort();
  clearTimeout(pollTimer);
  const id = task.value?.task_id ?? draft.value.task_id;
  if (active.value && id)
    void commissioning
      .stop(id)
      .catch((error) =>
        console.warn(
          'Stopping the commissioning task requires lease expiry',
          String(error),
        ),
      );
});
</script>

<template>
  <div class="workspace" :aria-busy="busy">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex min-w-0 flex-wrap items-center gap-3">
        <Button
          class="flex-none"
          :aria-label="tr('back')"
          @click="emit('home')"
        >
          <IconifyIcon icon="lucide:arrow-left" />
        </Button>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="truncate text-lg font-semibold">{{ label }}</h1>
            <Tag color="blue">{{ titles[draft.protocol] }}</Tag>
            <Tag :color="draft.change_id ? 'green' : 'default'">
              {{
                draft.change_id
                  ? tr('published')
                  : tr('revision', { rev: draft.draft_rev })
              }}
            </Tag>
          </div>
          <div
            class="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground"
          >
            <span>
              {{ hostname }}
            </span>
            <span>
              {{ manualPath }}
            </span>
            <span>{{
              tr('sourcesCount', { count: draft.sources.length })
            }}</span>
            <span v-if="!draft.change_id" data-testid="setup-expires">
              {{ tr('accessExpires', { time: timestamp(draft.expires_ms) }) }}
            </span>
            <span v-if="source">{{
              tr('lastSource', { time: timestamp(source.created_ms) })
            }}</span>
          </div>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button :loading="busy" @click="run(refresh)">
          <IconifyIcon icon="lucide:refresh-cw" />{{ tr('reload') }}
        </Button>
        <Popconfirm
          v-if="!draft.change_id && options.edit"
          :title="tr('discardConfirm')"
          @confirm="close"
        >
          <Button :disabled="locked" danger>{{ tr('discard') }}</Button>
        </Popconfirm>
      </div>
    </header>
    <nav class="stage-strip" :aria-label="tr('title')">
      <button
        v-for="(name, index) in steps"
        :key="name"
        :aria-current="step === name ? 'step' : undefined"
        :data-testid="`step-${name}`"
        type="button"
        :disabled="
          (pendingSelection && name !== 'selection') ||
          (!!draft.change_id && name !== 'result') ||
          (name === 'result' && !currentChange)
        "
        @click="go(name)"
      >
        <span>{{ index + 1 }}</span>
        {{ tr(`step.${name}`) }}
      </button>
    </nav>
    <Alert
      v-if="draft.restored_from"
      class="mb-3"
      type="warning"
      show-icon
      data-testid="restore-intent"
      :message="tr('reverted', { revision: draft.restored_from })"
      :description="tr('restoreSafety')"
    />
    <Alert
      v-if="issue"
      class="mb-3"
      closable
      show-icon
      type="error"
      :message="issue"
      @close="issue = ''"
    />
    <Alert v-if="active" class="mb-3" type="info" show-icon>
      <template #message>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>
            {{ tr(`phase.${task?.phase ?? 'preparing'}`) }} ·
            {{ tr('candidates', { count: task?.entries ?? 0 }) }} ·
            {{ tr('gaps', { count: task?.gaps ?? 0 }) }}
          </span>
          <div class="flex gap-2">
            <Button size="small" @click="go('sources')">
              {{ tr('showTask') }}
            </Button>
            <Button
              danger
              :disabled="task?.phase === 'stopping' || busy"
              size="small"
              data-testid="stop-task"
              @click="stop"
            >
              {{ tr('stop') }}
            </Button>
          </div>
        </div>
      </template>
    </Alert>
    <Alert
      v-if="intent && !draft.change_id"
      class="mb-3"
      type="warning"
      :message="tr('pendingReceipt')"
    >
      <template #description>
        <code>{{ intent.change_id }}</code>
      </template>
      <template #action>
        <div class="flex flex-wrap gap-2">
          <Button
            size="small"
            @click="run(() => reloadResult(intent!.change_id))"
          >
            {{ tr('lookup') }}
          </Button>
          <Popconfirm :title="tr('refreshPreviewConfirm')" @confirm="preview">
            <Button size="small" :disabled="busy">
              {{ tr('replaceReview') }}
            </Button>
          </Popconfirm>
        </div>
      </template>
    </Alert>
    <Alert
      v-if="draft.engineering_source && !draft.change_id && step !== 'review'"
      show-icon
      type="info"
      :message="tr('mappingAttached')"
      class="mb-3"
    >
      <template #action>
        <Popconfirm :title="tr('detachConfirm')" @confirm="detach">
          <Button :disabled="locked" size="small">
            {{ tr('detach') }}
          </Button>
        </Popconfirm>
      </template>
    </Alert>
    <Endpoint v-if="step === 'connection'" />
    <Acquisition v-else-if="step === 'sources'" />
    <Catalog
      v-else-if="step === 'selection'"
      @batch-pending="pendingSelection = $event"
    />
    <Review v-else-if="step === 'review'" />
    <Outcome v-else-if="step === 'result'" />
    <Engineering
      v-if="engineeringSeen"
      v-show="step === 'engineering'"
      :original="asset"
    />
    <footer
      v-if="step !== 'result' && step !== 'review'"
      class="workspace-footer"
    >
      <div class="flex flex-wrap items-center gap-3">
        <div
          v-if="pendingSelection"
          data-testid="batch-not-saved"
          role="status"
        >
          <strong>{{ tr('batchNotSaved', { count: draft.selected }) }}</strong>
        </div>
        <strong v-else>{{ tr('chosen', { count: draft.selected }) }}</strong>
        <span v-if="pendingSelection" class="text-sm">{{
          tr('applyBeforeReview')
        }}</span>
        <template v-else-if="review">
          <span>
            {{
              tr('addCount', { count: review.new_points + review.new_actions })
            }}
          </span>
          <span>
            {{ tr('changedCount', { count: review.changed }) }}
          </span>
          <span>
            {{ tr('retained', { count: review.retained }) }}
          </span>
          <span class="text-destructive">{{
            tr('conflicts', { count: review.conflict_count })
          }}</span>
          <span>{{ tr('removeCount', { count: review.removed }) }}</span>
        </template>
        <span v-else class="text-xs text-muted-foreground">{{
          active ? tr('stopFirst') : tr('draftOnly')
        }}</span>
      </div>
      <Button
        type="primary"
        :disabled="active || busy || !options.publish || pendingSelection"
        data-testid="review-change"
        @click="preview"
      >
        {{ tr('review') }}
      </Button>
    </footer>
  </div>
</template>

<style scoped>
.workspace {
  min-width: 0;
}

.stage-strip {
  display: flex;
  gap: 5px;
  padding: 5px;
  margin: 20px 0;
  overflow: auto;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
}

.stage-strip button {
  display: flex;
  flex: 1;
  gap: 8px;
  align-items: center;
  justify-content: center;
  padding: 9px 12px;
  font-weight: 500;
  white-space: nowrap;
  border-radius: 6px;
}

.stage-strip button span {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  font-size: 12px;
  border: 1px solid hsl(var(--border));
  border-radius: 50%;
}

.stage-strip button[aria-current] {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 9%);
}

.stage-strip button[aria-current] span {
  color: hsl(var(--primary-foreground));
  background: hsl(var(--primary));
}

.stage-strip button:disabled {
  opacity: 0.43;
}

.workspace-footer {
  position: sticky;
  bottom: 0;
  z-index: 4;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  margin-top: 16px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
  box-shadow: 0 -5px 22px #12224008;
}
</style>
