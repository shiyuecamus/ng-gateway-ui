<script setup lang="ts">
import type { CommissioningReviewView } from '#/api/generated/commissioning-review-view';

import { computed } from 'vue';

import { tr } from './workspace';

const props = defineProps<{ projection: CommissioningReviewView['storage'] }>();
const warning = computed(() => {
  const { fits, remaining, permanent_growth } = props.projection;
  return !fits || BigInt(remaining) < BigInt(permanent_growth);
});
const bytes = (value: string) =>
  tr('capacity.bytes', { value: BigInt(value).toLocaleString() });
</script>

<template>
  <details
    class="rounded-lg border px-3 py-2 text-sm"
    :class="{
      'border-destructive/40 bg-destructive/5': !projection.fits,
      'border-warning/50': warning && projection.fits,
    }"
    data-testid="publication-space"
    :open="warning"
  >
    <summary
      class="cursor-pointer font-medium tabular-nums"
      :class="{ 'text-destructive': !projection.fits }"
      aria-live="polite"
    >
      {{
        projection.fits
          ? tr('capacity.postCommit', {
              available: bytes(projection.remaining),
            })
          : tr('capacity.shortfall', { amount: bytes(projection.shortfall) })
      }}
    </summary>
    <dl class="mt-2 space-y-1 text-xs tabular-nums">
      <div class="flex flex-wrap justify-between gap-x-2">
        <dt>{{ tr('capacity.projected') }}</dt>
        <dd data-testid="projected-bytes">
          {{ bytes(projection.projected) }} / {{ bytes(projection.ceiling) }}
        </dd>
      </div>
      <div class="flex flex-wrap justify-between gap-x-2">
        <dt>{{ tr('capacity.permanentGrowth') }}</dt>
        <dd>{{ bytes(projection.permanent_growth) }}</dd>
      </div>
      <div class="flex flex-wrap justify-between gap-x-2">
        <dt>{{ tr('capacity.permanentAfter') }}</dt>
        <dd>{{ bytes(projection.permanent_after) }}</dd>
      </div>
    </dl>
    <p class="mt-2 text-xs text-muted-foreground">
      {{
        tr('capacity.protected', {
          setup: bytes(projection.onboarding_reserve),
          editing: bytes(projection.editing_reserve),
        })
      }}
    </p>
    <p v-if="!projection.fits" class="mt-2 text-xs">
      {{ tr('capacity.recover') }}
    </p>
  </details>
</template>
