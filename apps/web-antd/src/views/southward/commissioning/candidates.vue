<script setup lang="ts">
import type {
  CommissioningEntriesView,
  EntryView,
} from '#/api/generated/commissioning-entries-view';
import type { CommissioningInventoryView } from '#/api/generated/commissioning-inventory-view';
import type {
  CommissioningSelectRequest,
  EntryFilter,
} from '#/api/generated/commissioning-select-request';

import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import { IconifyIcon } from '@vben/icons';
import { DataType } from '@vben/types';
import { downloadFileFromBlob } from '@vben/utils';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Popconfirm,
  Select,
  Spin,
  Tag,
} from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';
import { downloadEngineeringOriginal } from '#/api/core/engineering';

import Binding from './binding.vue';
import { timestamp, tr, useSession } from './workspace';

const emit = defineEmits<{ batchPending: [pending: boolean] }>();
const {
  draft,
  source,
  task,
  deviceRef,
  options,
  locked,
  go,
  report,
  refresh,
  inspect,
  openAsset,
  run,
} = useSession();
const route = useRoute();
const ordinal = computed(() => {
  const n = Number(route.query.ordinal);
  return Number.isSafeInteger(n) &&
    n > 0 &&
    route.query.source === source.value?.source_id
    ? n
    : undefined;
});
const data = shallowRef<CommissioningEntriesView>();
const loading = ref(false);
const failure = ref(false);
const reload = ref(0);
const pendingSearch = ref('');
const search = ref('');
const parent = ref<string>();
const pendingParent = ref('');
const kind = shallowRef<EntryView['purpose']>();
const selected = ref(false);
const history = ref<string[]>([]);
const cursor = computed(() => history.value.at(-1));
const all = ref(false);
const checked = shallowRef(new Set<number>());
const focus = shallowRef<EntryView>();
const purposes = ['point', 'action', 'branch', 'device', 'service'].map(
  (value) => ({ value, label: tr(`role.${value}`) }),
);
const types = new Map<number, string>(
  Object.entries(DataType).map(([key, value]) => [value, key]),
);
type Disposition = NonNullable<EntryFilter['disposition']>;
const inventory = shallowRef<CommissioningInventoryView>();
const partition = ref<Disposition>();
const partitions: Disposition[] = [
  'conflict',
  'new',
  'changed',
  'site',
  'same',
  'unavailable',
  'outside',
];
const categories = computed(() =>
  partitions.filter((key) => !!inventory.value?.counts[key]),
);
const analyzing = shallowRef<AbortController>();
const filter = computed<EntryFilter>(() => ({
  inventory_id: inventory.value?.inventory_id,
  disposition: partition.value,
  parent: parent.value,
  purpose: kind.value,
  search: search.value || undefined,
  selected_only: selected.value,
}));
const query = computed(() => ({
  version: draft.value.draft_rev,
  source: source.value?.source_id,
  ordinal: ordinal.value,
  filter: filter.value,
}));
const pageSize = Math.min(100, options.page);
const device = computed(() =>
  draft.value.devices.find((item) => item.local_ref === deviceRef.value),
);
const targets = computed(() =>
  draft.value.devices.map((row) => ({ label: row.name, value: row.local_ref })),
);
const available = computed(
  () =>
    !loading.value &&
    !failure.value &&
    !analyzing.value &&
    !!data.value &&
    !locked.value,
);
const records = computed(() => data.value?.entries ?? []);
const coverage = computed(() => source.value?.interrogation);
const volume = computed(() =>
  all.value
    ? tr('except', { count: checked.value.size })
    : tr('rows', { count: checked.value.size }),
);
const any = computed(() => all.value || checked.value.size > 0);
watch(any, (pending) => emit('batchPending', pending), { flush: 'sync' });
onBeforeUnmount(() => emit('batchPending', false));
const changed = computed(
  () =>
    search.value !== pendingSearch.value.trim() ||
    (parent.value ?? '') !== pendingParent.value.trim(),
);
let generation = 0;
function clearIndex() {
  analyzing.value?.abort();
  analyzing.value = undefined;
  partition.value = undefined;
  inventory.value = undefined;
}
onBeforeUnmount(() => analyzing.value?.abort());
watch(
  [() => draft.value.draft_rev, deviceRef, () => source.value?.source_id],
  clearIndex,
  { flush: 'sync' },
);
async function analyze() {
  if (!device.value || !source.value || locked.value || analyzing.value) return;
  const controller = new AbortController();
  analyzing.value = controller;
  const snapshot = draft.value;
  const ref = device.value.local_ref;
  const id = source.value.source_id;
  try {
    const result = await commissioning.inventory(
      snapshot.draft_id,
      {
        expected_draft_rev: snapshot.draft_rev,
        device_ref: ref,
        source_id: id,
      },
      controller.signal,
    );
    if (
      controller.signal.aborted ||
      analyzing.value !== controller ||
      deviceRef.value !== ref
    )
      return;
    if (
      result.draft_rev !== snapshot.draft_rev ||
      result.source_id !== id ||
      Object.values(result.counts).reduce<number>(
        (sum, n) => sum + (n ?? 0),
        0,
      ) !== source.value?.entries
    )
      throw new Error(tr('stale'));
    partition.value = undefined;
    inventory.value = result;
  } catch (error) {
    if (!controller.signal.aborted) report(error);
  } finally {
    if (analyzing.value === controller) analyzing.value = undefined;
  }
}
watch(
  () => source.value?.source_id,
  () => {
    kind.value = undefined;
    pendingSearch.value = '';
    pendingParent.value = '';
    selected.value = false;
    apply();
  },
);
watch(
  query,
  () => {
    history.value = [];
    reset();
  },
  { immediate: true, flush: 'sync' },
);
watch(
  [query, cursor, reload],
  async ([state, after], _, cleanup) => {
    data.value = undefined;
    failure.value = false;
    focus.value = undefined;
    loading.value = false;
    if (!state.source) return;
    const token = ++generation;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    loading.value = true;
    try {
      const range = state.ordinal
        ? { ordinal: state.ordinal }
        : { count: pageSize, cursor: after, ...state.filter };
      const rows = await commissioning.entries(
        draft.value.draft_id,
        { draft_rev: state.version, source_id: state.source, ...range },
        controller.signal,
      );
      if (controller.signal.aborted || token !== generation) return;
      if (rows.draft_rev !== state.version || rows.source_id !== state.source)
        throw new Error(tr('stale'));
      data.value = rows;
      focus.value = rows.entries[0];
    } catch (error) {
      if (!controller.signal.aborted && token === generation) {
        failure.value = true;
        report(error);
      }
    } finally {
      if (generation === token) loading.value = false;
    }
  },
  { immediate: true },
);

const download = shallowRef<AbortController>();
watch(source, (_, __, cleanup) => cleanup(() => download.value?.abort()), {
  immediate: true,
});
async function original() {
  const current = source.value;
  const digest = current?.asset_digest;
  if (!current || !digest) return;
  await run(async () => {
    const controller = new AbortController();
    download.value = controller;
    const data = await downloadEngineeringOriginal(digest, controller.signal);
    if (
      !controller.signal.aborted &&
      source.value?.source_id === current.source_id
    )
      downloadFileFromBlob({
        source: data,
        fileName: `${digest}.${current.kind === 'workbook' ? 'xlsx' : 'json'}`,
      });
  });
}

function apply() {
  if (any.value) return;
  search.value = pendingSearch.value.trim();
  parent.value = pendingParent.value.trim() || undefined;
}

function reset() {
  all.value = false;
  checked.value = new Set();
}
function includeAll() {
  reset();
  all.value = true;
}
function eligible(row: EntryView) {
  return (
    row.purpose === 'point' &&
    row.readable &&
    !row.unavailable &&
    (all.value || !row.selection)
  );
}
function toggle(row: EntryView) {
  if (!eligible(row) || !device.value || changed.value || !available.value)
    return;
  const next = new Set(checked.value);
  if (next.has(row.ordinal)) next.delete(row.ordinal);
  else if (next.size < 4096) next.add(row.ordinal);
  else {
    report(new Error(tr('selectionBound')));
    return;
  }
  checked.value = next;
}
function marked(row: EntryView) {
  return eligible(row) && checked.value.has(row.ordinal) !== all.value;
}
function value(row: EntryView) {
  const sample = row.sample;
  if (!sample?.value_present) return tr('noValue');
  const raw = JSON.stringify(sample.value);
  return raw?.length > 100 ? `${raw.slice(0, 100)}…` : raw;
}
function access(row: EntryView) {
  if (row.readable) return tr(row.writable ? 'access.2' : 'access.0');
  return row.writable ? tr('access.1') : tr('notApplicable');
}

async function assign() {
  if (
    !available.value ||
    !any.value ||
    changed.value ||
    !device.value ||
    !source.value
  )
    return;
  const request: CommissioningSelectRequest = {
    expected_draft_rev: draft.value.draft_rev,
    source_id: source.value.source_id,
    intent: 'add',
    choice: { device_ref: device.value.local_ref },
    ...(all.value
      ? {
          filter: { ...filter.value, purpose: 'point' },
          except: [...checked.value],
        }
      : { ordinals: [...checked.value] }),
  };
  await run(async () => {
    await commissioning.select(draft.value.draft_id, request);
    await refresh();
  });
}
</script>

<template>
  <Card v-if="!source">
    <Empty :description="tr('emptySource')">
      <Button type="primary" @click="go('sources')">
        {{ tr('chooseSource') }}
      </Button>
    </Empty>
  </Card>
  <div v-else class="catalog">
    <aside class="min-w-0 rounded-lg border bg-card p-3">
      <div class="mb-3 flex items-center justify-between gap-2">
        <strong>{{
          tr('sourcesCount', { count: draft.sources.length })
        }}</strong>
        <Button
          size="small"
          :disabled="any"
          :aria-label="tr('chooseSource')"
          @click="go('sources')"
        >
          <IconifyIcon icon="lucide:plus" />
        </Button>
      </div>
      <div class="max-h-80 space-y-1 overflow-auto">
        <button
          v-for="item in draft.sources.toReversed()"
          :key="item.source_id"
          type="button"
          class="source"
          :aria-current="
            item.source_id === source.source_id ? 'true' : undefined
          "
          :disabled="any"
          :data-testid="`source-${item.kind}`"
          @click="inspect(item.source_id)"
        >
          <div class="break-words font-medium">{{ item.label }}</div>
          <div class="my-1 text-xs">
            {{ tr(`source.${item.kind}`) }} · {{ item.entries }}
          </div>
          <div class="text-xs text-muted-foreground">
            {{ timestamp(item.created_ms) }}
          </div>
        </button>
      </div>
      <div class="mt-3 space-y-2 border-t pt-3 text-xs">
        <Tag :color="source.complete && !source.gaps ? 'green' : 'gold'">
          {{
            tr(source.complete && !source.gaps ? 'windowComplete' : 'partial')
          }}
        </Tag>
        <p v-if="source.endpoint" class="break-all">{{ source.endpoint }}</p>
        <p>
          {{ tr('gaps', { count: source.gaps }) }}
          <span v-if="source.first">
            {{ source.first }} – {{ source.last }}
          </span>
        </p>
        <p v-if="source.reason" class="break-words">{{ source.reason }}</p>
        <template v-if="coverage">
          <p>
            {{ tr(coverage.counter ? 'reading.counter' : 'reading.general') }} ·
            CA {{ coverage.ca }} · {{ coverage.qualifier }}
          </p>
          <p>ACTCON · {{ coverage.acceptance?.join(' / ') ?? '—' }}</p>
          <p>ACTTERM · {{ coverage.termination.join(' / ') }}</p>
          <p>
            {{
              tr(coverage.completed ? 'termination' : 'incompleteTermination')
            }}
          </p>
        </template>
        <details>
          <summary class="cursor-pointer">SHA-256</summary>
          <code class="break-all">{{ source.digest }}</code>
        </details>
        <Button
          v-if="
            source.asset_digest &&
            ['workbook', 'engineering'].includes(source.kind)
          "
          size="small"
          data-testid="download-source"
          @click="original"
        >
          {{ tr('downloadSource') }}
        </Button>
        <Button
          v-if="source.asset_digest && ['scl', 'mms'].includes(source.kind)"
          size="small"
          :disabled="any"
          @click="openAsset(source.asset_digest)"
        >
          {{ tr('step.engineering') }}
        </Button>
        <Button
          v-if="task?.phase === 'connected'"
          size="small"
          @click="go('sources')"
        >
          {{ tr('showTask') }}
        </Button>
      </div>
    </aside>
    <section class="min-w-0 rounded-lg border bg-card p-4">
      <div class="flex flex-wrap items-center gap-2">
        <Select
          v-if="targets.length > 0"
          v-model:value="deviceRef"
          :disabled="any"
          :aria-label="tr('bindDevice')"
          show-search
          option-filter-prop="label"
          :options="targets"
          class="min-w-40 flex-1"
        />
        <Button
          :type="targets.length > 0 ? 'default' : 'primary'"
          :disabled="any"
          @click="go('connection')"
        >
          {{ tr('manageDevices') }}
        </Button>
        <Button
          v-if="device && !ordinal && options.edit && !analyzing"
          data-testid="inventory-start"
          :disabled="locked || !source.entries || any"
          @click="analyze"
        >
          {{ tr(inventory ? 'compareAgain' : 'compareAll') }}
        </Button>
        <Button
          v-if="analyzing"
          data-testid="inventory-cancel"
          @click="clearIndex"
        >
          {{ tr('cancelCompare') }}
        </Button>
      </div>
      <div
        v-if="inventory && !ordinal"
        class="my-3 space-y-2 rounded-lg border bg-muted/40 p-3"
        data-testid="inventory"
      >
        <div class="flex flex-wrap items-center justify-between gap-1">
          <strong>{{
            tr('compared', {
              count: source.entries.toLocaleString(),
              name: device?.name ?? '',
            })
          }}</strong>
          <Button type="link" size="small" :disabled="any" @click="clearIndex">
            {{ tr('closeInventory') }}
          </Button>
        </div>
        <div class="flex flex-wrap gap-1">
          <Button
            size="small"
            :type="!partition ? 'primary' : 'default'"
            :disabled="any"
            data-testid="partition-all"
            :aria-pressed="!partition"
            @click="partition = undefined"
          >
            {{ tr('allCandidates') }}
          </Button>
          <Button
            v-for="name in categories"
            :key="name"
            size="small"
            :type="partition === name ? 'primary' : 'default'"
            :disabled="any"
            :data-testid="`partition-${name}`"
            :aria-pressed="partition === name"
            @click="partition = name"
          >
            {{ tr(`disposition.${name}`) }} ·
            {{ inventory.counts[name]?.toLocaleString() }}
          </Button>
        </div>
        <p v-if="inventory.installed_revision" class="text-xs">
          {{
            tr('installedReview', {
              version: inventory.installed_revision,
              count: inventory.unseen,
            })
          }}
        </p>
        <p class="text-xs text-muted-foreground">{{ tr('inventoryNote') }}</p>
      </div>
      <div v-if="ordinal" class="my-3 flex items-center justify-between gap-2">
        <span>{{ tr('row', { ordinal }) }}</span>
        <Button
          size="small"
          data-testid="full-source"
          @click="inspect(source.source_id)"
        >
          {{ tr('returnPage') }}
        </Button>
      </div>
      <template v-else>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <Input
            v-model:value="pendingSearch"
            :disabled="any"
            :placeholder="tr('search')"
            :aria-label="tr('search')"
            class="min-w-36 flex-1"
            allow-clear
            :maxlength="256"
            data-testid="candidate-search"
            @press-enter="apply"
          />
          <Select
            v-model:value="kind"
            :disabled="any"
            allow-clear
            :aria-label="tr('purpose')"
            :placeholder="tr('purpose')"
            :options="purposes"
            class="min-w-28"
          />
          <Button
            :type="changed ? 'primary' : 'default'"
            :disabled="any"
            data-testid="apply-search"
            @click="apply"
          >
            {{ tr('filter') }}
          </Button>
        </div>
        <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
          <details class="min-w-36 flex-1">
            <summary class="cursor-pointer text-sm text-muted-foreground">
              {{ tr('matchParent') }}
            </summary>
            <Input
              v-model:value="pendingParent"
              :disabled="any"
              :aria-label="tr('matchParent')"
              allow-clear
              @press-enter="apply"
            />
          </details>
          <Checkbox v-model:checked="selected" :disabled="any">
            {{ tr('selectedOnly') }}
          </Checkbox>
        </div>
        <div
          v-if="!kind || kind === 'point'"
          class="my-3 rounded-md bg-muted/50 p-2"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <Button
              v-if="!all"
              size="small"
              :disabled="
                records.length === 0 ||
                !device ||
                !available ||
                changed ||
                selected
              "
              data-testid="choose-all"
              @click="includeAll"
            >
              {{ tr('chooseAll') }}
            </Button>
            <strong v-if="any" data-testid="batch-count" class="text-sm">{{
              tr('batchCount', { volume })
            }}</strong>
            <Button
              v-if="any"
              size="small"
              :disabled="locked"
              type="link"
              data-testid="reset-batch"
              @click="reset"
            >
              {{ tr('reset') }}
            </Button>
            <Popconfirm
              v-if="device"
              :title="
                tr('assignConfirm', { device: device.name, count: volume })
              "
              @confirm="assign"
            >
              <Button
                size="small"
                type="primary"
                data-testid="assign"
                :disabled="!any || !available || changed"
              >
                {{ tr('assign') }}
              </Button>
            </Popconfirm>
          </div>
          <p class="mt-2 text-xs text-muted-foreground">
            {{ tr(device ? 'bulkRead' : 'chooseBatchDevice') }}
          </p>
        </div>
      </template>
      <Spin :spinning="loading">
        <Alert v-if="failure" type="error" :message="tr('fetchFailed')">
          <template #action>
            <Button size="small" @click="reload++">
              {{ tr('reload') }}
            </Button>
          </template>
        </Alert>
        <Empty
          v-else-if="records.length === 0 && !loading"
          class="my-8"
          :description="tr(source.entries ? 'emptyResults' : 'notObserved')"
        />
        <div v-else class="max-h-[56vh] overflow-auto rounded-lg border">
          <table class="entries" data-testid="candidate-table">
            <thead>
              <tr>
                <th>{{ tr('pick') }}</th>
                <th>{{ tr('nativeName') }}</th>
                <th>{{ tr('permissions') }}</th>
                <th>{{ tr('latest') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in records"
                :key="row.ordinal"
                :aria-selected="row.ordinal === focus?.ordinal"
              >
                <td>
                  <IconifyIcon
                    v-if="row.selection"
                    icon="lucide:circle-check"
                    :aria-label="tr('selected')"
                    class="size-4 text-green-600"
                  />
                  <Checkbox
                    v-else-if="!ordinal && eligible(row)"
                    :checked="marked(row)"
                    :disabled="!available || !device || changed"
                    :aria-label="row.label"
                    @change="toggle(row)"
                  />
                  <span v-else class="text-muted-foreground">{{
                    row.ordinal
                  }}</span>
                </td>
                <td>
                  <button
                    type="button"
                    class="block w-full text-left"
                    :data-testid="`entry-${row.ordinal}`"
                    @click="focus = row"
                  >
                    <strong class="break-words">{{ row.label }}</strong>
                    <div
                      v-if="row.assessment"
                      class="mt-1 break-words text-xs"
                      :class="
                        row.assessment.category === 'conflict'
                          ? 'text-destructive'
                          : 'text-muted-foreground'
                      "
                    >
                      {{ tr(`disposition.${row.assessment.category}`) }}
                      <span v-if="row.assessment.existing_id">
                        #{{ row.assessment.existing_id }}
                      </span>
                      · {{ tr(`reason.${row.assessment.reason}`) }}
                    </div>
                    <div
                      class="mt-1 max-w-56 truncate text-xs text-muted-foreground"
                      :title="row.native_id"
                    >
                      {{ row.native_id }}
                    </div>
                  </button>
                </td>
                <td>
                  <Tag
                    :color="
                      row.unavailable
                        ? 'gold'
                        : row.purpose === 'action'
                          ? 'purple'
                          : 'default'
                    "
                  >
                    {{ tr(`role.${row.purpose}`) }}
                  </Tag>
                  <div
                    class="mt-1 whitespace-nowrap text-xs text-muted-foreground"
                  >
                    {{ row.data_type === null ? '' : types.get(row.data_type) }}
                    {{ access(row) }}
                  </div>
                </td>
                <td>
                  <div class="max-w-36 truncate">
                    {{ row.sample ? value(row) : '—' }}
                  </div>
                  <div v-if="row.unavailable" class="text-xs text-amber-600">
                    {{ tr('restricted') }}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Spin>
      <div class="mt-3 flex items-center justify-between gap-2">
        <Button
          size="small"
          :disabled="loading || history.length === 0"
          @click="history.pop()"
        >
          {{ tr('previous') }}
        </Button>
        <span class="text-xs text-muted-foreground">{{
          tr('page', { page: history.length + 1, count: records.length })
        }}</span>
        <Button
          size="small"
          :disabled="loading || !data?.cursor"
          @click="data?.cursor && history.push(data.cursor)"
        >
          {{ tr('next') }}
        </Button>
      </div>
    </section>
    <Binding
      v-if="
        focus &&
        data &&
        source.source_id === data.source_id &&
        draft.draft_rev === data.draft_rev
      "
      :key="[data.source_id, data.draft_rev, focus.ordinal].join(':')"
      :entry="focus"
      :batch-pending="any"
      :source-id="source.source_id"
      :revision="data.draft_rev"
    />
  </div>
</template>

<style scoped>
.catalog {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.source {
  width: 100%;
  padding: 10px;
  font-size: 14px;
  text-align: left;
  border-radius: 6px;
}

.source:hover,
.entries tbody tr:hover {
  background: hsl(var(--muted) / 65%);
}

.source[aria-current],
.entries tbody tr[aria-selected='true'] {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 8%);
}

.entries {
  width: 100%;
  font-size: 14px;
  border-collapse: collapse;
}

.entries th,
.entries td {
  padding: 9px;
  text-align: left;
  border-bottom: 1px solid hsl(var(--border));
}

.entries th {
  position: sticky;
  top: 0;
  z-index: 1;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  background: hsl(var(--muted));
}

@media (width >= 960px) {
  .catalog {
    grid-template-columns: 12rem minmax(0, 1fr);
  }

  .catalog > :last-child:not(section) {
    grid-column: 2;
  }
}

@media (width >= 1320px) {
  .catalog {
    grid-template-columns: minmax(11rem, 1fr) minmax(0, 3fr) minmax(
        19rem,
        1.8fr
      );
  }

  .catalog > :last-child:not(section) {
    grid-column: auto;
  }
}
</style>
