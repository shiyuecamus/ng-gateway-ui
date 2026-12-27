<script setup lang="ts">
import type {
  CommissioningComparisonView,
  ComparisonEntry,
} from '#/api/generated/commissioning-comparison-view';
import type { CommissioningReviewView } from '#/api/generated/commissioning-review-view';

import { computed, ref, shallowRef, watch } from 'vue';

import { DataType } from '@vben/types';

import { Alert, Button, Empty, Spin, Tag } from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';

import { object, tr, useSession } from './workspace';

type Category = CommissioningComparisonView['category'];
type Column = 'adopted' | 'base' | 'current' | 'offered' | 'proposed';
const props = defineProps<{ review: CommissioningReviewView }>();
const {
  report,
  inspect,
  go,
  draft,
  run,
  locked,
  refresh: reload,
  preview,
} = useSession();
const categories: Category[] = [
  'conflict',
  'changed',
  'added',
  'removed',
  'retained',
  'unseen',
  'outside',
  'scope',
];
const available = computed(() =>
  categories.filter((category) => !!props.review.breakdown[category]),
);
const category = ref<Category>(available.value[0] ?? 'scope');
const page = shallowRef<CommissioningComparisonView>();
const focus = shallowRef<ComparisonEntry>();
const pending = ref(false);
type Decision = 'installed' | 'proposed';
const choices = ref<Record<string, Decision>>({});
const resolved = computed(
  () =>
    !!focus.value?.overlaps.length &&
    focus.value.overlaps.every((key) => !!choices.value[key]),
);
watch(focus, () => {
  choices.value = {};
});
async function resolveFields() {
  const item = focus.value;
  const results = page.value;
  if (
    !item?.source ||
    !item.existing_id ||
    !results ||
    results.category !== 'conflict' ||
    !resolved.value ||
    locked.value
  )
    return;
  const { ordinal, source_id } = item.source;
  const point_id = item.existing_id;
  const split = (decision: Decision) =>
    item.overlaps.filter((name) => choices.value[name] === decision);
  const resolution = {
    point_id,
    start: results.start,
    preview_id: results.preview_id,
    installed: split('installed'),
    proposed: split('proposed'),
  };
  const saved = await run(async () => {
    const result = await commissioning.select(props.review.draft_id, {
      expected_draft_rev: props.review.draft_rev,
      source_id,
      ordinals: [ordinal],
      intent: 'resolve',
      resolution,
    });
    const updated = await reload();
    return updated.draft_rev === result.draft_rev;
  });
  if (saved) await preview();
}
const failed = ref(false);
const refresh = ref(0);
const cursors = ref<string[]>([]);
const cursor = computed(() => cursors.value.at(-1));
const columns = computed<Column[]>(() => {
  const entry = focus.value;
  if (!entry) return [];
  const visible: Column[] = [
    'adopted',
    'base',
    'current',
    'offered',
    'proposed',
  ];
  return visible.filter(
    (name) => entry[name] !== null && entry[name] !== undefined,
  );
});
const types = new Map<number, string>(
  Object.entries(DataType).map(([key, value]) => [value, key]),
);
const labels: Record<string, string> = {
  application_id: 'appId',
  application_name: 'appName',
  application_revision: 'appRevision',
  point_id: 'referenceId',
  min_value: 'lowerBound',
  max_value: 'upperBound',
  transform_data_type: 'transformedType',
  name: 'pointName',
  key: 'pointKey',
  unit: 'unit',
  type: 'purpose',
  data_type: 'dataType',
  access_mode: 'permissions',
  transform_scale: 'scale',
  transform_offset: 'offset',
  transform_negate: 'negate',
  driver_config: 'nativeConfig',
  report_source_count: 'reportBindingCount',
  goose_source_count: 'gooseBindingCount',
  bindings_bytes: 'bindingBytes',
  bindings_sha256: 'bindingHash',
  target: 'writeTarget',
  command: 'commandKey',
  native_id: 'address',
  'driver_config.ca': 'stationCode',
  'driver_config.ioa': 'informationAddress',
  'driver_config.typeId': 'nativeType',
  'driver_config.nodeId': 'nodeAddress',
  'driver_config.logicalDevice': 'logicalDomain',
  'driver_config.write': 'nativeWriter',
  device_name: 'deviceName',
  device_type: 'deviceType',
  driver_id: 'driver',
  period: 'period',
  connection_policy: 'connectionSettings',
  status: 'status',
};
const rows = computed(() => {
  const selected = focus.value;
  if (!selected) return [];
  const sources = columns.value.map((column) => {
    const fields = object(selected[column]);
    const simplified = { ...fields };
    const config = object(fields.driver_config);
    if (
      !Array.isArray(fields.driver_config) &&
      Object.keys(config).length > 0
    ) {
      delete simplified.driver_config;
      for (const [key, value] of Object.entries(config))
        simplified[`driver_config.${key}`] = value;
    }
    return simplified;
  });
  const keys = [
    ...new Set(sources.flatMap((source) => Object.keys(source))),
  ].filter((key) =>
    sources.some((source) => source[key] !== null && source[key] !== undefined),
  );
  return keys
    .map((key) => {
      const data = sources.map((source) => {
        if (!Object.hasOwn(source, key)) return undefined;
        const value = source[key];
        if (value === null) return tr('unset');
        if (typeof value === 'boolean') return tr(value ? 'yes' : 'no');
        if (typeof value === 'string') return value;
        if (
          (key === 'data_type' || key === 'transform_data_type') &&
          typeof value === 'number'
        )
          return types.get(value) ?? String(value);
        if (key === 'access_mode' && typeof value === 'number')
          return tr(`access.${value}`);
        if (key === 'status' && typeof value === 'number')
          return tr(value === 0 ? 'enabledState' : 'state.disabled');
        return JSON.stringify(value, null, 2);
      });
      const variants = new Set(
        sources
          .filter((source) => Object.hasOwn(source, key))
          .map((source) => JSON.stringify(source[key])),
      );
      const name = labels[key];
      const overlap = !!selected.overlaps.includes(key);
      return {
        name: name ? tr(name) : key,
        details: key,
        overlap,
        changed: variants.size > 1,
        data,
      };
    })
    .toSorted(
      (a, b) =>
        Number(b.overlap) - Number(a.overlap) ||
        Number(b.changed) - Number(a.changed),
    );
});
function select(value: Category) {
  category.value = value;
  cursors.value = [];
}
function locate(item: ComparisonEntry) {
  if (!item.source) return;
  if (item.source.source_id === draft.value.engineering_source)
    go('engineering');
  else inspect(item.source.source_id, item.source.ordinal);
}
const original = computed(() =>
  draft.value.sources.find(
    (v) => v.source_id === focus.value?.source?.source_id,
  ),
);
watch(
  [category, cursor, refresh],
  async ([role, after], _, cleanup) => {
    const view = props.review;
    page.value = undefined;
    focus.value = undefined;
    pending.value = true;
    failed.value = false;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    try {
      const result = await commissioning.comparison(
        view.draft_id,
        {
          preview_id: view.preview_id,
          draft_rev: view.draft_rev,
          category: role,
          cursor: after,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (
        result.preview_id !== view.preview_id ||
        result.draft_rev !== view.draft_rev ||
        result.category !== role ||
        result.total !== view.breakdown[role]
      )
        throw new Error(tr('stale'));
      page.value = result;
      focus.value = result.items[0];
    } catch (error) {
      if (!controller.signal.aborted) {
        failed.value = true;
        report(error);
      }
    } finally {
      if (!controller.signal.aborted) pending.value = false;
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="min-w-0">
    <div
      class="my-3 flex flex-wrap gap-2"
      role="group"
      :aria-label="tr('diffTitle')"
    >
      <Button
        v-for="name in available"
        :key="name"
        size="small"
        :type="name === category ? 'primary' : 'default'"
        :aria-pressed="category === name"
        :data-testid="`comparison-${name}`"
        @click="select(name)"
      >
        {{ tr(`difference.${name}`) }} ·
        {{ review.breakdown[name]?.toLocaleString() }}
      </Button>
    </div>
    <p
      v-if="category === 'outside' || category === 'unseen'"
      class="my-2 text-xs text-muted-foreground"
    >
      {{ tr('absence') }}
    </p>
    <Spin :spinning="pending">
      <Alert v-if="failed" type="error" :message="tr('fetchFailed')">
        <template #action>
          <Button @click="refresh++">{{ tr('reload') }}</Button>
        </template>
      </Alert>
      <Empty
        v-else-if="!page?.items.length && !pending"
        :description="tr('emptyResults')"
      />
      <template v-if="page">
        <div
          class="max-h-64 overflow-auto rounded-lg border"
          data-testid="comparison-list"
        >
          <button
            v-for="(row, index) in page.items"
            :key="page.start + index"
            type="button"
            class="reviewed-row"
            :aria-pressed="row === focus"
            @click="focus = row"
          >
            <span class="flex min-w-0 items-center gap-2">
              <span class="text-xs text-muted-foreground">{{
                page.start + index + 1
              }}</span>
              <Tag>
                {{ tr(`role.${row.kind}`) }}
              </Tag>
              <strong class="truncate">
                {{ row.key }}
              </strong>
              <code v-if="row.existing_id" class="text-xs">
                #{{ row.existing_id }}
              </code>
            </span>
            <span
              class="text-xs"
              :class="
                category === 'conflict'
                  ? 'text-destructive'
                  : 'text-muted-foreground'
              "
            >
              {{
                row.reason === 'add_awaiting_first_sample' &&
                review.activation === 'disabled'
                  ? tr('addedDisabled')
                  : tr(`reason.${row.reason}`)
              }}
            </span>
          </button>
        </div>
        <div
          v-if="page.cursor || cursors.length > 0"
          class="my-3 flex flex-wrap items-center justify-between gap-2"
        >
          <Button
            size="small"
            :disabled="cursors.length === 0"
            @click="cursors.pop()"
          >
            {{ tr('previous') }}
          </Button>
          <span class="text-xs text-muted-foreground">
            {{ page.start + 1 }} – {{ page.start + page.items.length }} /
            {{ page.total }}
          </span>
          <Button
            data-testid="next-comparison"
            size="small"
            :disabled="!page.cursor"
            @click="page?.cursor && cursors.push(page.cursor)"
          >
            {{ tr('next') }}
          </Button>
        </div>
      </template>
    </Spin>
    <div
      v-if="focus"
      class="min-w-0 space-y-2 border-t pt-4"
      data-testid="comparison-fields"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <strong class="break-all">{{ focus.key }}</strong>
        <Button v-if="focus.source" size="small" @click="locate(focus)">
          {{ tr('locate') }}
        </Button>
      </div>
      <p v-if="focus.previous" class="break-all text-xs text-muted-foreground">
        {{ tr('priorDeclaration') }} · {{ focus.previous.source_id }} /
        {{ focus.previous.ordinal }}
      </p>
      <p v-if="focus.source" class="break-all text-xs text-muted-foreground">
        {{ tr('offeredDeclaration') }} ·
        {{ original?.label ?? focus.source.source_id }} /
        {{ focus.source.ordinal }}
      </p>
      <Alert
        v-if="focus.overlaps.length > 0"
        type="warning"
        show-icon
        :message="tr('conflictValues')"
        :description="tr('conflictHint')"
      />
      <div class="max-h-96 overflow-auto rounded border">
        <table class="fields" data-testid="field-diff">
          <thead>
            <tr>
              <th scope="col">{{ tr('fieldName') }}</th>
              <th v-for="name in columns" :key="name" scope="col">
                {{ tr(`column.${name}`) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="field in rows"
              :key="field.details"
              :data-testid="
                field.details === 'native_id' ? 'native-address-row' : undefined
              "
              :class="{ 'bg-primary/5': field.changed }"
            >
              <th scope="row" :title="field.details">
                <span :class="{ 'text-primary': field.changed }">{{
                  field.name
                }}</span>
              </th>
              <td v-for="(value, index) in field.data" :key="index">
                <label
                  v-if="
                    field.overlap &&
                    (columns[index] === 'current' ||
                      columns[index] === 'proposed')
                  "
                  class="flex cursor-pointer items-center gap-2 text-primary"
                >
                  <input
                    v-model="choices[field.details]"
                    type="radio"
                    :name="`resolve-${field.details}`"
                    :disabled="locked"
                    :aria-label="`${field.name} · ${tr(`column.${columns[index]}`)}`"
                    :data-testid="`resolve-${field.details}-${columns[index]}`"
                    :value="
                      columns[index] === 'current' ? 'installed' : 'proposed'
                    "
                  />
                  {{
                    tr(
                      columns[index] === 'current'
                        ? 'useInstalled'
                        : 'useProposal',
                    )
                  }}
                </label>
                <pre>{{ value ?? '—' }}</pre>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Button
        v-if="focus.overlaps.length > 0"
        data-testid="resolve-fields"
        type="primary"
        :disabled="!resolved || locked"
        @click="resolveFields"
      >
        {{ tr('reconcile') }}
      </Button>
      <details v-if="focus.choice">
        <summary class="cursor-pointer text-sm">
          {{ tr('savedFields') }}
        </summary>
        <pre
          class="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs"
          v-text="JSON.stringify(focus.choice, null, 2)"
        ></pre>
      </details>
    </div>
  </div>
</template>

<style scoped>
.reviewed-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 10px 12px;
  text-align: left;
  border-bottom: 1px solid hsl(var(--border));
}

.reviewed-row:last-child {
  border-bottom: none;
}

.reviewed-row:hover {
  background: hsl(var(--muted) / 70%);
}

.reviewed-row[aria-pressed='true'] {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 8%);
}

.fields {
  width: 100%;
  min-width: 32rem;
  font-size: 12px;
  text-align: left;
  table-layout: fixed;
  border-collapse: collapse;
}

.fields th,
.fields td {
  padding: 8px;
  vertical-align: top;
  overflow-wrap: anywhere;
  border-bottom: 1px solid hsl(var(--border));
}

.fields tr:last-child td,
.fields tr:last-child th {
  border-bottom: none;
}

.fields th {
  max-width: 13rem;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.fields thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  white-space: normal;
  background: hsl(var(--muted));
}

.fields tbody th {
  position: sticky;
  left: 0;
  z-index: 1;
  background: hsl(var(--card));
}

.fields pre {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>
