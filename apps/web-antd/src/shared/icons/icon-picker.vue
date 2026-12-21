<script setup lang="ts">
import type { Category } from './search';

import { computed, nextTick, ref, shallowRef, watch } from 'vue';

import { IconifyIcon, Search, X } from '@vben/icons';
import { $t } from '@vben/locales';

import { Button, Input, Modal, Pagination, Select, Spin } from 'ant-design-vue';

import { loadMenuIcons } from './catalog';
import { categories, indexChoices, searchIcons } from './search';

defineOptions({ name: 'GatewayIconPicker', inheritAttrs: false });

const props = defineProps<{
  disabled?: boolean;
  placeholder?: string;
  value?: string;
}>();
const emit = defineEmits<{ change: [string]; 'update:value': [string] }>();

const visible = ref(false);
const searchInput = ref<{ focus: () => void }>();
const loading = ref(false);
const failed = ref(false);
const query = ref('');
const category = ref<Category>('all');
const current = ref(1);
const pageSize = 36;
const entries = shallowRef<ReturnType<typeof indexChoices>>([]);
const options = computed(() =>
  ['all', ...categories, 'other'].map((value) => ({
    label: $t(`icons.${value}`),
    value,
  })),
);
const matches = computed(() =>
  searchIcons(entries.value, category.value, query.value),
);
const results = computed(() =>
  matches.value.slice((current.value - 1) * pageSize, current.value * pageSize),
);
const unavailable = computed(
  () =>
    props.value &&
    entries.value.length > 0 &&
    !entries.value.some((entry) => entry.id === props.value),
);

watch([category, query], () => {
  current.value = 1;
});

// The dialog is teleported and mounted lazily. Focus both on first mount and
// on re-open so keyboard search and Escape work without an extra click.
watch(
  [visible, searchInput],
  async ([shown, input]) => {
    if (!shown || !input) return;
    await nextTick();
    if (visible.value) input.focus();
  },
  { flush: 'post' },
);

async function load() {
  if (entries.value.length > 0) return;
  loading.value = true;
  failed.value = false;
  try {
    entries.value = indexChoices(await loadMenuIcons());
  } catch (error) {
    failed.value = true;
    console.error('Unable to open the local icon catalog', error);
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.value,
  (value) => {
    if (value) void load();
  },
  { immediate: true },
);

async function open() {
  if (props.disabled) return;
  query.value = '';
  category.value = 'all';
  visible.value = true;
  await load();
  if (!visible.value || query.value || category.value !== 'all') return;
  const selected = entries.value.findIndex((entry) => entry.id === props.value);
  current.value = selected === -1 ? 1 : Math.floor(selected / pageSize) + 1;
}

function select(id: string) {
  if (props.disabled || (id && !entries.value.some((entry) => entry.id === id)))
    return;
  visible.value = false;
  if (id !== props.value) {
    emit('update:value', id);
    emit('change', id);
  }
}
</script>

<template>
  <div class="flex w-full items-center gap-1">
    <Button
      v-bind="$attrs"
      class="flex min-w-0 flex-1 items-center gap-2"
      :disabled="disabled"
      aria-haspopup="dialog"
      :aria-expanded="visible"
      @click="open"
    >
      <IconifyIcon v-if="value" :icon="value" class="size-5 shrink-0" />
      <span class="truncate">{{
        value || placeholder || $t('icons.choose')
      }}</span>
    </Button>
    <Button
      v-if="value"
      :disabled="disabled"
      :aria-label="$t('icons.clear')"
      @click="select('')"
    >
      <X class="size-4" />
    </Button>
  </div>
  <div v-if="unavailable" class="text-xs text-warning" role="status">
    {{ $t('icons.unavailable') }}
  </div>
  <Modal
    v-model:open="visible"
    :title="$t('icons.choose')"
    :footer="null"
    :width="580"
  >
    <div class="my-3 flex flex-col gap-2 sm:flex-row">
      <Input
        ref="searchInput"
        v-model:value="query"
        class="w-full sm:min-w-36 sm:flex-1"
        :placeholder="$t('icons.search')"
        :aria-label="$t('icons.search')"
        allow-clear
      >
        <template #prefix>
          <Search class="size-4 text-muted-foreground" />
        </template>
      </Input>
      <Select
        v-model:value="category"
        :options="options"
        :aria-label="$t('icons.category')"
        class="w-full sm:w-36"
      />
    </div>
    <div v-if="failed" role="alert">
      {{ $t('icons.error') }}
      <Button @click="load">{{ $t('icons.retry') }}</Button>
    </div>
    <Spin v-else :spinning="loading">
      <div
        v-if="results.length > 0"
        class="grid grid-cols-6 gap-1 sm:grid-cols-9"
      >
        <button
          v-for="{ id } of results"
          :key="id"
          type="button"
          :aria-label="id"
          :title="id"
          :disabled="disabled"
          :aria-pressed="value === id"
          class="flex h-11 items-center justify-center rounded-md border hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          :class="
            value === id
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-transparent'
          "
          @click="select(id)"
        >
          <IconifyIcon :icon="id" class="size-6" />
        </button>
      </div>
      <div v-else class="p-8 text-center text-muted-foreground" role="status">
        {{ loading ? $t('icons.loading') : $t('icons.empty') }}
      </div>
      <Pagination
        v-if="matches.length > pageSize"
        v-model:current="current"
        :page-size="pageSize"
        :total="matches.length"
        :show-size-changer="false"
        class="mt-3 flex justify-center"
        size="small"
        simple
      />
    </Spin>
  </Modal>
</template>
