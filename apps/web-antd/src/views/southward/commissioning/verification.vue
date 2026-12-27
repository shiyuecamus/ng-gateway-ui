<script setup lang="ts">
import type { VerificationHost } from './workspace';

import type {
  ChannelOutcome,
  CommissioningChangeView,
} from '#/api/generated/commissioning-change-view';
import type {
  CommissioningVerificationView,
  DeliveryView,
  VerificationMember,
} from '#/api/generated/commissioning-verification-view';

import { computed, ref, shallowRef, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Spin,
  Tag,
} from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';
import { requestId } from '#/shared/request-id';

import { object, timestamp, tr } from './workspace';

const props = defineProps<{
  changeId: string;
  channel: ChannelOutcome;
  current: boolean;
  evidence: Exclude<CommissioningChangeView['evidence'], 'summary'>;
  host: VerificationHost;
}>();
const { busy, run, report, reloadResult } = props.host;
const requested = ref('');
const latest = computed(() => props.channel.verification?.run_id);
const windowId = computed(() => requested.value || latest.value);
const selected = shallowRef(new Set<number>());
const appList = ref('');
const data = shallowRef<CommissioningVerificationView>();
const current = computed(
  () =>
    data.value?.summary ??
    (requested.value ? undefined : props.channel.verification),
);
const loading = ref(false);
const failure = ref(false);
const app = ref<number>();
const point = ref<number>();
const appliedPoint = ref<number>();
const history = ref<number[]>([]);
const after = computed(() => history.value.at(-1));
const refresh = ref(0);
const canRecheck = computed(
  () =>
    props.current &&
    !busy.value &&
    !!current.value &&
    current.value.state !== 'active' &&
    current.value.run_id === latest.value,
);
const cutoff = computed(() =>
  selected.value.size > 0
    ? tr('repeatPart', { count: selected.value.size })
    : tr('repeatAll'),
);
const query = computed(() => ({
  run: windowId.value,
  point_id: appliedPoint.value,
  app_id: app.value,
  after: after.value,
}));
function choose(id: number) {
  const set = new Set(selected.value);
  if (set.has(id)) set.delete(id);
  else if (set.size < 4096) set.add(id);
  else {
    report(new Error(tr('selectionBound')));
    return;
  }
  selected.value = set;
}
function target(row: VerificationMember) {
  return row.first_qualified ? row.first : row.subsequent_qualified;
}
function output(row: DeliveryView) {
  return object(object(row.original).output);
}
function delivery(row: DeliveryView) {
  const record = object(row.original);
  return row.kind === 'delivery' &&
    typeof record.delivery_id === 'string' &&
    record.boundary !== 'not_applicable'
    ? record.delivery_id
    : undefined;
}
function sample(entry: unknown) {
  const original = object(object(entry).sample);
  const value = JSON.stringify(original.value) ?? '—';
  return value.length > 100 ? `${value.slice(0, 100)}…` : value;
}
function filter() {
  history.value = [];
  appliedPoint.value = point.value || undefined;
}
function findWindow(id?: null | string) {
  requested.value = id ?? '';
}
watch(
  [windowId, app, appliedPoint],
  () => {
    history.value = [];
  },
  { flush: 'sync' },
);
watch(
  windowId,
  () => {
    appliedPoint.value = undefined;
    point.value = undefined;
    app.value = undefined;
    selected.value = new Set();
    appList.value = '';
  },
  { flush: 'sync' },
);
watch(
  [query, refresh],
  async ([scope], previous, cleanup) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    cleanup(() => {
      controller.abort();
      clearTimeout(timer);
    });
    if (scope !== previous?.[0]) data.value = undefined;
    failure.value = false;
    if (!scope.run) {
      loading.value = false;
      return;
    }
    loading.value = !data.value;
    try {
      const page = await commissioning.verification(
        scope.run,
        {
          limit: 50,
          after: scope.after,
          point_id: scope.point_id,
          app_id: scope.app_id,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (
        page.summary.run_id !== scope.run ||
        page.summary.change_id !== props.changeId ||
        page.summary.channel_id !== props.channel.channel_id ||
        page.summary.revision !== props.channel.target_revision
      )
        throw new Error(tr('stale'));
      data.value = page;
      if (page.summary.state === 'active')
        timer = setTimeout(() => refresh.value++, 1500);
    } catch (error) {
      if (!controller.signal.aborted) {
        failure.value = true;
        report(error);
      }
    } finally {
      if (!controller.signal.aborted) loading.value = false;
    }
  },
  { immediate: true },
);
async function recheck() {
  if (!canRecheck.value) return;
  await run(async () => {
    const apps = appList.value.trim()
      ? appList.value.split(',').map((s) => Number(s.trim()))
      : [];
    if (
      apps.length > 128 ||
      apps.some((id) => !Number.isSafeInteger(id) || id < 1) ||
      new Set(apps).size !== apps.length
    )
      throw new Error(tr('applicationInvalid'));
    const record = await commissioning.recheck(props.changeId, {
      channel_id: props.channel.channel_id,
      revision: props.channel.target_revision,
      points: [...selected.value].toSorted((a, b) => a - b),
      applications: apps.toSorted((a, b) => a - b),
    });
    requested.value = record.run_id;
    await reloadResult(props.changeId);
  });
}
async function inspect(row: VerificationMember, ticket: DeliveryView) {
  const window = windowId.value;
  const id = delivery(ticket);
  if (!window || !id || props.evidence !== 'readback') return;
  await run(async () => {
    await commissioning.inspect(window, {
      check_id: requestId(),
      point_id: row.point_id,
      app_id: ticket.app_id,
      delivery_id: id,
    });
    if (window === windowId.value) ++refresh.value;
  });
}
</script>

<template>
  <div class="space-y-4 border-t pt-4" data-testid="verification">
    <header class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="font-semibold">{{ tr('samples') }}</h3>
        <Tag
          v-if="current"
          data-testid="proof-state"
          :color="
            current.state === 'complete' &&
            current.activated &&
            current.gaps === '0'
              ? 'green'
              : current.state === 'active' && current.gaps === '0'
                ? 'blue'
                : 'gold'
          "
        >
          {{ tr(`window.${current.state}`) }}
        </Tag>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button
          v-if="current?.predecessor"
          size="small"
          @click="findWindow(current.predecessor)"
        >
          {{ tr('previousRun') }}
        </Button>
        <Button
          v-if="requested && requested !== latest"
          size="small"
          @click="findWindow()"
        >
          {{ tr('latestRun') }}
        </Button>
        <Button
          v-if="windowId"
          size="small"
          :loading="loading"
          @click="++refresh"
        >
          {{ tr('reload') }}
        </Button>
      </div>
    </header>
    <Alert v-if="!windowId" type="info" show-icon :message="tr('noRun')" />
    <Alert v-if="failure" type="error" :message="tr('fetchFailed')" />
    <template v-if="current">
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div
          v-for="metric in [
            'expected',
            'observed',
            'qualified',
            'gaps',
          ] as const"
          :key="metric"
          class="rounded-lg bg-muted/60 p-3"
        >
          <p class="text-sm text-muted-foreground">
            {{ tr(`metric.${metric}`) }}
          </p>
          <strong
            :data-testid="`proof-${metric}`"
            class="my-1 block text-lg tabular-nums"
          >
            {{ current[metric] }}
          </strong>
        </div>
      </div>
      <div class="space-y-1 text-xs text-muted-foreground">
        <p>
          {{ timestamp(current.started_ms) }} –
          {{ timestamp(current.finished_ms ?? current.deadline_ms) }} ·
          {{ tr('attempt', { attempt: current.attempt }) }}
        </p>
        <p class="break-all">
          {{ tr('runIdentity') }} {{ current.run_id }} · {{ tr('boot') }}
          {{ current.boot_id }}
        </p>
      </div>
      <Alert
        v-if="current.gaps !== '0'"
        data-testid="verification-gap"
        type="warning"
        show-icon
        :message="tr('incompleteProof')"
      />
      <p
        v-if="current.state === 'active'"
        class="text-xs text-muted-foreground"
      >
        {{ tr('pendingProof') }}
      </p>
      <Alert
        v-if="!current.activated"
        type="warning"
        :message="tr('unapplied')"
      />
      <Alert
        type="info"
        show-icon
        :message="tr('customerUnknown')"
        :description="tr('deliveryHelp')"
      />
      <div class="flex flex-wrap items-center gap-2">
        <InputNumber
          v-model:value="point"
          :min="1"
          :precision="0"
          :placeholder="tr('pointId')"
          :aria-label="tr('pointId')"
          class="!w-36"
          @press-enter="filter"
        />
        <Button @click="filter">{{ tr('filter') }}</Button>
        <Select
          v-if="app || data?.applications.length"
          v-model:value="app"
          allow-clear
          :placeholder="tr('allApps')"
          :aria-label="tr('allApps')"
          :options="
            data?.applications.map((value) => ({ value, label: `#${value}` }))
          "
          class="min-w-36"
        />
      </div>
      <Spin :spinning="loading">
        <div class="max-h-[60vh] divide-y overflow-auto rounded-lg border">
          <Empty
            v-if="!loading && !data?.rows.length"
            class="my-4"
            :description="tr('emptyResults')"
          />
          <div
            v-for="row in data?.rows"
            :key="row.point_id"
            class="space-y-2 p-3 text-sm"
          >
            <div class="flex flex-wrap items-center gap-2">
              <Checkbox
                v-if="canRecheck"
                :checked="selected.has(row.point_id)"
                :aria-label="row.key"
                @change="choose(row.point_id)"
              />
              <strong class="break-all">{{ row.key }}</strong>
              <span
                class="text-xs text-muted-foreground"
                :title="row.source?.source_id"
              >
                {{
                  row.source
                    ? tr('sourceRow', { ordinal: row.source.ordinal })
                    : tr('directEditSource')
                }}
              </span>
              <span class="text-xs text-muted-foreground">
                #{{ row.device_id }} / #{{ row.point_id }}
              </span>
              <Tag
                :color="target(row) ? 'green' : row.first ? 'gold' : 'default'"
              >
                {{
                  tr(
                    target(row)
                      ? 'hasGood'
                      : row.first
                        ? 'hasFirst'
                        : 'waiting',
                  )
                }}
              </Tag>
              <code v-if="row.first" class="break-all">{{
                sample(row.first)
              }}</code>
              <span v-if="row.subsequent_qualified">
                → {{ sample(row.subsequent_qualified) }}
              </span>
            </div>
            <details v-if="row.first">
              <summary class="cursor-pointer text-xs text-muted-foreground">
                {{ tr('sampleEvidence') }}
              </summary>
              <pre
                class="my-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs"
                v-text="
                  JSON.stringify(
                    {
                      source: row.source,
                      first: row.first,
                      subsequent_qualified: row.subsequent_qualified,
                    },
                    null,
                    2,
                  )
                "
              ></pre>
            </details>
            <p
              v-if="row.outputs.length === 0"
              class="text-xs text-muted-foreground"
            >
              {{
                tr(
                  data?.applications.length
                    ? 'awaitDelivery'
                    : 'noDestinations',
                )
              }}
            </p>
            <div
              v-for="(ticket, index) in row.outputs"
              :key="index"
              class="flex flex-wrap items-start justify-between gap-2 border-l-2 pl-3"
            >
              <div class="min-w-0 flex-1">
                <span class="break-all">
                  #{{ ticket.app_id }} · {{ ticket.field }}
                </span>
                <span class="ml-2 text-xs text-muted-foreground">{{
                  timestamp(ticket.observed_ms)
                }}</span>
                <p
                  v-if="object(ticket.original).finding"
                  class="mt-1 font-medium"
                >
                  {{ tr(`finding.${object(ticket.original).finding}`) }}
                </p>
                <p v-else class="mt-1 text-xs">
                  {{ tr(`boundary.${object(ticket.original).boundary}`) }} ·
                  {{ tr(`output.${output(ticket).state}`) }}
                </p>
                <details>
                  <summary class="cursor-pointer text-xs text-muted-foreground">
                    {{ tr('original') }}
                  </summary>
                  <pre
                    class="my-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs"
                    v-text="JSON.stringify(ticket.original, null, 2)"
                  ></pre>
                </details>
              </div>
              <Popconfirm
                v-if="delivery(ticket) && props.evidence === 'readback'"
                :title="tr('inspectConfirm', { app: ticket.app_id })"
                @confirm="inspect(row, ticket)"
              >
                <Button size="small" :disabled="busy">
                  {{ tr('inspect') }}
                </Button>
              </Popconfirm>
            </div>
            <Alert
              v-if="row.more_outputs"
              :message="tr('moreOutputs')"
              show-icon
            />
          </div>
        </div>
      </Spin>
      <div class="flex items-center justify-between gap-2">
        <Button
          size="small"
          :disabled="history.length === 0 || loading"
          @click="history.pop()"
        >
          {{ tr('previous') }}
        </Button>
        <span class="text-xs text-muted-foreground">{{
          tr('page', {
            page: history.length + 1,
            count: data?.rows.length ?? 0,
          })
        }}</span>
        <Button
          size="small"
          :disabled="!data?.next || !!appliedPoint || loading"
          @click="data?.next && history.push(data.next)"
        >
          {{ tr('next') }}
        </Button>
      </div>
      <div v-if="canRecheck" class="space-y-2 border-t pt-4">
        <p class="text-sm text-muted-foreground">{{ tr('recheckHint') }}</p>
        <div class="flex flex-wrap gap-2">
          <Input
            v-model:value="appList"
            class="min-w-48 flex-1"
            :placeholder="tr('recheckApps')"
            :aria-label="tr('recheckApps')"
          />
          <Button v-if="selected.size > 0" @click="selected = new Set()">
            {{ tr('reset') }}
          </Button>
          <Popconfirm :title="cutoff" @confirm="recheck">
            <Button data-testid="recheck">{{ cutoff }}</Button>
          </Popconfirm>
        </div>
      </div>
    </template>
  </div>
</template>
