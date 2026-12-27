<script setup lang="ts">
import type { CapacityView } from '#/api/generated/commissioning-options-view';

import { computed } from 'vue';

import { formatBytes } from '@vben/utils';

import { Alert, Progress } from 'ant-design-vue';

import { tr } from './workspace';

const props = defineProps<{ snapshot: CapacityView }>();
const number = (n: string) => BigInt(n).toLocaleString();
function bytes(n: string) {
  const value = BigInt(n);
  return value > BigInt(Number.MAX_SAFE_INTEGER)
    ? `${value.toLocaleString()} B`
    : formatBytes(Number(value));
}

const rows = computed(() => {
  const report = props.snapshot;
  return (
    [
      'onboarding',
      'previews',
      'source_bytes',
      'original_files',
      'original_bytes',
      'evidence_bytes',
    ] as const
  ).map((key) => {
    const measure = report[key];
    const format = key.endsWith('_bytes') ? bytes : number;
    const limit = BigInt(measure.limit);
    const consumed = BigInt(measure.used);
    const remaining = BigInt(measure.available);
    const ratio = limit > 0n ? Number((1000n * consumed) / limit) / 10 : 100;
    return {
      key,
      used: format(measure.used),
      limit: format(measure.limit),
      available: format(measure.available),
      ratio: Math.min(100, ratio),
      low: remaining === 0n || ratio >= 90,
      full: remaining === 0n,
      exact: tr('capacity.exact', {
        used: number(measure.used),
        limit: number(measure.limit),
        available: number(measure.available),
      }),
    };
  });
});
const publication = computed(() => {
  const ceiling = BigInt(props.snapshot.publication_ceiling);
  const used = BigInt(props.snapshot.source_bytes.used);
  return {
    available: bytes((ceiling > used ? ceiling - used : 0n).toString()),
    ceiling: bytes(ceiling.toString()),
    low: used * 10n >= ceiling * 9n,
  };
});
const warning = computed(
  () =>
    publication.value.low ||
    rows.value.some((r) => r.low) ||
    props.snapshot.onboarding_available === '0' ||
    props.snapshot.edit_available === '0',
);
</script>
<template>
  <details
    class="mt-4 rounded-lg border bg-card p-4 text-sm"
    data-testid="access-capacity"
    :open="warning"
  >
    <summary class="cursor-pointer font-medium">
      {{ tr('capacity.title') }}
    </summary>
    <div class="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
      <section
        v-for="item in rows"
        :key="item.key"
        :title="item.exact"
        :data-testid="`capacity-${item.key}`"
      >
        <div class="flex flex-wrap justify-between gap-2">
          <strong>{{ tr(`capacity.${item.key}`) }}</strong>
          <span class="tabular-nums">{{ item.used }} / {{ item.limit }}</span>
        </div>
        <Progress
          :percent="item.ratio"
          :show-info="false"
          size="small"
          :status="item.full ? 'exception' : 'normal'"
          :stroke-color="item.low && !item.full ? '#d97706' : undefined"
        />
        <p class="text-xs text-muted-foreground">
          {{ tr('capacity.available', { value: item.available }) }}
        </p>
      </section>
    </div>
    <p class="mt-3 text-xs text-muted-foreground">
      {{
        tr('capacity.reserved', {
          setup: bytes(snapshot.onboarding_available),
          editing: bytes(snapshot.edit_available),
        })
      }}
      {{
        tr('capacity.history', {
          history: bytes(snapshot.history_bytes),
          preview: bytes(snapshot.preview_bytes),
        })
      }}
    </p>
    <p class="mt-1 text-xs" data-testid="publication-available">
      {{
        tr('capacity.publishRoom', {
          available: publication.available,
          ceiling: publication.ceiling,
        })
      }}
    </p>
    <p v-if="snapshot.retirement_pending" class="mt-2">
      {{ tr('capacity.retirement') }}
    </p>
    <Alert
      v-if="warning"
      type="warning"
      class="mt-3"
      show-icon
      :message="tr('capacity.pressure')"
      :description="tr('capacity.actions')"
    />
  </details>
</template>
