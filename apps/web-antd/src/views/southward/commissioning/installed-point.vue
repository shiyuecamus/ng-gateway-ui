<script setup lang="ts">
import type {
  PointDetailView,
  PointPageView,
} from '#/api/generated/point-page-view';

import { computed, ref, shallowRef, watch } from 'vue';

import { Button, Input, Select } from 'ant-design-vue';

import { fetchPointPage } from '#/api/core/point';

import { tr, useSession } from './workspace';

const props = defineProps<{ device: number }>();
const chosen = defineModel<number>();
const { report } = useSession();
const field = ref<'key' | 'name'>('key');
const search = ref('');
const pending = ref('');
const page = ref(1);
const loading = ref(false);
const rows = shallowRef<PointPageView>();
const point = computed<PointDetailView | undefined>(() =>
  rows.value?.records.find((row) => row.id === chosen.value),
);

watch(pending, () => {
  chosen.value = undefined;
});
watch([() => props.device, field], () => {
  page.value = 1;
  pending.value = '';
  search.value = '';
});
watch(
  [() => props.device, field, page, search],
  async ([device, key, number, query], _, cleanup) => {
    const controller = new AbortController();
    cleanup(() => controller.abort());
    rows.value = undefined;
    chosen.value = undefined;
    loading.value = true;
    try {
      const result = await fetchPointPage(
        {
          device_id: device,
          page: String(number),
          page_size: '50',
          [key]: query || undefined,
          sort_by: 'name',
          sort_order: 'asc',
        },
        controller.signal,
      );
      if (!controller.signal.aborted) rows.value = result;
    } catch (error) {
      if (!controller.signal.aborted) report(error);
    } finally {
      if (!controller.signal.aborted) loading.value = false;
    }
  },
  { immediate: true },
);
function find() {
  page.value = 1;
  search.value = pending.value.trim();
}
</script>

<template>
  <div class="my-3 grid gap-2">
    <div class="flex gap-1">
      <Select
        v-model:value="field"
        :options="[
          { value: 'key', label: tr('pointKey') },
          { value: 'name', label: tr('pointName') },
        ]"
        :aria-label="tr('field')"
      />
      <Input
        v-model:value="pending"
        :aria-label="tr('searchExisting')"
        @press-enter="find"
      />
      <Button @click="find">{{ tr('filter') }}</Button>
    </div>
    <Select
      v-model:value="chosen"
      :loading="loading"
      :disabled="loading || pending.trim() !== search"
      allow-clear
      :placeholder="tr('chooseExisting')"
      :aria-label="tr('chooseExisting')"
      :options="
        rows?.records.map((row) => ({
          value: row.id,
          label: `${row.name} · ${row.key} · #${row.id}`,
        }))
      "
    />
    <div
      v-if="rows && rows.pages > 1"
      class="flex items-center justify-between gap-2"
    >
      <Button :disabled="page < 2" size="small" @click="--page">
        {{ tr('previous') }}
      </Button>
      <span>{{ page }} / {{ rows.pages }}</span>
      <Button :disabled="page >= rows.pages" size="small" @click="++page">
        {{ tr('next') }}
      </Button>
    </div>
    <div v-if="point" class="rounded border p-2 text-xs">
      <strong>{{ tr('oldBinding') }} · #{{ point.id }}</strong>
      <p>
        {{ point.key }} · {{ point.data_type }} · {{ point.unit ?? '—' }} ·
        {{ tr(`access.${point.access_mode}`) }}
      </p>
      <p>
        {{ tr('scale') }} {{ point.transform_scale ?? 1 }} · {{ tr('offset') }}
        {{ point.transform_offset ?? 0 }}
      </p>
      <pre class="mt-1 whitespace-pre-wrap break-all">{{
        JSON.stringify(point.driver_config, null, 2)
      }}</pre>
    </div>
  </div>
</template>
