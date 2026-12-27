<script setup lang="ts">
import type { EntryView } from '#/api/generated/commissioning-entries-view';

import { computed } from 'vue';

import { $t } from '@vben/locales';

import { Tag } from 'ant-design-vue';

import { timestamp, tr } from './workspace';

const props = defineProps<{ sample: NonNullable<EntryView['sample']> }>();
const path = computed(() => props.sample.acquisition);
const validity = computed(() => props.sample.quality?.validity ?? 'unknown');
const color = {
  good: 'success',
  invalid: 'error',
  questionable: 'warning',
  unknown: 'default',
};
const negotiated = computed(() =>
  path.value.kind === 'opcua_subscription' ? path.value : undefined,
);
const category = computed(() => {
  const acquisition = path.value;
  if (acquisition.kind !== 'iec104') return tr(`reading.${acquisition.kind}`);
  const cause = acquisition.cause;
  switch (cause) {
    case 1: {
      return tr('reading.periodic');
    }
    case 2: {
      return tr('reading.background');
    }
    case 3: {
      return tr('reading.spontaneous');
    }
    case 5: {
      return tr('reading.request');
    }
    case 20: {
      return tr('reading.general');
    }
    case 37: {
      return tr('reading.generalCounter');
    }
    default: {
      if (cause >= 21 && cause <= 36)
        return tr('reading.group', { group: cause - 20 });
      if (cause >= 38 && cause <= 41)
        return tr('reading.counterGroup', { group: cause - 37 });
      return tr('reading.monitoring');
    }
  }
});
const slower = computed(() => {
  const item = negotiated.value;
  return (
    !!item &&
    ((item.requested_sampling_ms > 0 &&
      item.revised_sampling_ms > item.requested_sampling_ms) ||
      item.revised_publishing_ms > item.requested_publishing_ms ||
      item.revised_queue_size < item.requested_queue_size)
  );
});
const rawQuality = computed(() => {
  const raw = props.sample.quality?.raw;
  if (!raw) return;
  return raw.bytes
    .map((byte) => byte.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
});
</script>

<template>
  <section
    class="space-y-2 rounded-md border p-3 text-xs"
    data-testid="observed-sample"
  >
    <div class="flex flex-wrap items-center justify-between gap-1">
      <strong>{{ category }}</strong>
      <div>
        <Tag v-if="sample.quality?.test" color="warning">
          {{ $t('page.monitor.realtime.sourceMode.test') }}
        </Tag>
        <Tag class="!m-0" :color="color[validity]">
          {{ $t(`page.monitor.realtime.quality.${validity}`) }}
        </Tag>
      </div>
    </div>
    <p v-if="path.kind === 'iec104'" class="tabular-nums">
      COT {{ path.cause }} · OA {{ path.originator }}
      <Tag v-if="path.negative" color="error">
        {{ tr('reading.negative') }}
      </Tag>
    </p>
    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
      <dt class="text-muted-foreground">{{ tr('reading.received') }}</dt>
      <dd class="m-0 break-words" :title="sample.received_ms">
        {{ timestamp(sample.received_ms) }}
      </dd>
      <dt class="text-muted-foreground">
        {{ $t('page.monitor.realtime.table.sourceTime') }}
      </dt>
      <dd class="m-0 break-all">{{ sample.source_time ?? '—' }}</dd>
      <template v-if="sample.quality?.raw">
        <dt class="text-muted-foreground">{{ tr('reading.qualityBits') }}</dt>
        <dd
          class="m-0 break-all font-mono"
          :title="sample.quality.raw.protocol"
        >
          {{ rawQuality }} · {{ sample.quality.raw.bit_len }} bit
        </dd>
      </template>
    </dl>
    <template v-if="negotiated">
      <table
        class="w-full text-right tabular-nums"
        data-testid="ua-negotiation"
      >
        <caption class="sr-only">
          {{
            tr('reading.opcua_subscription')
          }}
        </caption>
        <thead>
          <tr class="border-b text-muted-foreground">
            <th scope="col" class="py-1 text-left">
              {{ tr('reading.parameter') }}
            </th>
            <th scope="col">{{ tr('reading.requested') }}</th>
            <th scope="col">{{ tr('reading.negotiated') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr data-testid="sampling-rate">
            <th scope="row" class="pt-1 text-left font-normal">
              {{ tr('reading.sampling') }}
            </th>
            <td>
              {{
                negotiated.requested_sampling_ms === 0
                  ? tr('reading.fastest')
                  : `${negotiated.requested_sampling_ms} ms`
              }}
            </td>
            <td
              :class="{
                'font-semibold':
                  negotiated.requested_sampling_ms !==
                  negotiated.revised_sampling_ms,
              }"
            >
              {{
                negotiated.revised_sampling_ms === 0
                  ? tr('reading.byChange')
                  : `${negotiated.revised_sampling_ms} ms`
              }}
            </td>
          </tr>
          <tr data-testid="publishing-rate">
            <th scope="row" class="text-left font-normal">
              {{ tr('reading.publishing') }}
            </th>
            <td>{{ negotiated.requested_publishing_ms }} ms</td>
            <td
              :class="{
                'font-semibold':
                  negotiated.requested_publishing_ms !==
                  negotiated.revised_publishing_ms,
              }"
            >
              {{ negotiated.revised_publishing_ms }} ms
            </td>
          </tr>
          <tr data-testid="monitored-queue">
            <th scope="row" class="text-left font-normal">
              {{ tr('reading.queue') }}
            </th>
            <td>{{ negotiated.requested_queue_size }}</td>
            <td
              :class="{
                'font-semibold':
                  negotiated.requested_queue_size !==
                  negotiated.revised_queue_size,
              }"
            >
              {{ negotiated.revised_queue_size }}
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="slower" class="font-medium text-amber-700 dark:text-amber-400">
        {{ tr('reading.reduced') }}
      </p>
      <p class="text-muted-foreground">
        {{
          tr(
            negotiated.revised_queue_size === 1
              ? 'reading.latestOnly'
              : negotiated.discard_oldest
                ? 'reading.dropFirst'
                : 'reading.replaceLast',
          )
        }}
      </p>
      <p class="text-muted-foreground">{{ tr('reading.timingHelp') }}</p>
    </template>
  </section>
</template>
