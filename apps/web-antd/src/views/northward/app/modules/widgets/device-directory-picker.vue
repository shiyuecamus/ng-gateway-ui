<script lang="ts" setup>
import type { DeviceDirectoryView } from '#/api/generated/device-directory-view';

import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowReactive,
  watch,
} from 'vue';

import { $t } from '@vben/locales';

import { Alert, Button, Checkbox, Empty, Spin, Tag } from 'ant-design-vue';

import { fetchDeviceDirectory } from '#/api/core/app-sub';

defineOptions({ inheritAttrs: false });
const selected = defineModel<number[]>('value', { default: () => [] });
const activeChannel = ref<number>();
const showSelected = ref(false);
const selectionPage = ref(0);
const label = 'page.northward.app.subscriptionForm';
const selectedLabels = new Map<number, string>();
const selectedSet = computed(() => new Set(selected.value));
const pageSize = 50;
const visibleSelection = computed(() =>
  selected.value.slice(
    selectionPage.value * pageSize,
    (selectionPage.value + 1) * pageSize,
  ),
);

type Cursor = number | undefined;
function level() {
  return shallowReactive({
    page: { records: [], next_after_id: null } as DeviceDirectoryView,
    after: undefined as Cursor,
    history: [] as Cursor[],
    request: undefined as AbortController | undefined,
    loading: false,
    failed: false,
    retry: undefined as (() => Promise<void>) | undefined,
  });
}
const channels = level();
const devices = level();
type Level = typeof channels;

function reset(state: Level) {
  state.request?.abort();
  state.request = undefined;
  state.page = { records: [], next_after_id: null };
  state.history = [];
  state.after = undefined;
  state.loading = false;
  state.failed = false;
  state.retry = undefined;
}

async function load(
  state: Level,
  channel: Cursor,
  after: Cursor,
  history: Cursor[],
) {
  state.request?.abort();
  const controller = new AbortController();
  state.request = controller;
  state.loading = true;
  state.failed = false;
  state.retry = undefined;
  try {
    const page = await fetchDeviceDirectory(
      { channel_id: channel, after_id: after, page_size: pageSize },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    if (
      state === channels &&
      activeChannel.value !== undefined &&
      !page.records.some((entry) => entry.id === activeChannel.value)
    ) {
      activeChannel.value = undefined;
      reset(devices);
    }
    if (state === devices)
      for (const entry of page.records) {
        if (selectedSet.value.has(entry.id))
          selectedLabels.set(entry.id, entry.name);
      }
    state.after = after;
    state.history = history;
    state.page = page;
  } catch {
    if (!controller.signal.aborted) {
      state.failed = true;
      state.retry = () => load(state, channel, after, history);
    }
  } finally {
    if (!controller.signal.aborted) state.loading = false;
  }
}

function next(state: Level, channel: Cursor) {
  if (state.page.next_after_id !== null)
    return load(state, channel, state.page.next_after_id, [
      ...state.history,
      state.after,
    ]);
}
function previous(state: Level, channel: Cursor) {
  if (state.history.length > 0)
    return load(
      state,
      channel,
      state.history.at(-1),
      state.history.slice(0, -1),
    );
}
function expand(id: number) {
  reset(devices);
  activeChannel.value = activeChannel.value === id ? undefined : id;
  if (activeChannel.value !== undefined)
    return load(devices, id, undefined, []);
}
function toggle(id: number, name: string, checked: boolean) {
  if (checked) {
    if (selectedSet.value.has(id)) return;
    selectedLabels.set(id, name);
    selected.value = [...selected.value, id];
  } else {
    selectedLabels.delete(id);
    selected.value = selected.value.filter((value) => value !== id);
  }
}
watch(
  () => selected.value.length,
  (size) => {
    selectionPage.value = Math.min(
      selectionPage.value,
      Math.max(0, Math.ceil(size / pageSize) - 1),
    );
  },
);
onMounted(() => load(channels, undefined, undefined, []));
onBeforeUnmount(() => {
  channels.request?.abort();
  devices.request?.abort();
});
</script>

<template>
  <section class="w-full space-y-2" data-testid="subscription-device-directory">
    <div class="flex flex-wrap items-center gap-2">
      <Button
        size="small"
        :type="showSelected ? 'default' : 'primary'"
        @click="showSelected = false"
      >
        {{ $t(`${label}.channels`) }}
      </Button>
      <Button
        size="small"
        :type="showSelected ? 'primary' : 'default'"
        @click="showSelected = true"
      >
        {{ $t(`${label}.selected`, { count: selected.length }) }}
      </Button>
    </div>
    <template v-if="showSelected">
      <div class="flex flex-wrap gap-1">
        <Tag
          v-for="id in visibleSelection"
          :key="id"
          closable
          @close.prevent="toggle(id, '', false)"
        >
          {{ selectedLabels.get(id) ?? $t(`${label}.deviceId`, { id }) }}
        </Tag>
        <Empty
          v-if="selected.length === 0"
          :description="$t(`${label}.empty`)"
        />
      </div>
      <div class="flex gap-2">
        <Button
          size="small"
          :disabled="selectionPage === 0"
          @click="selectionPage--"
        >
          {{ $t(`${label}.previous`) }}
        </Button>
        <Button
          size="small"
          :disabled="(selectionPage + 1) * pageSize >= selected.length"
          @click="selectionPage++"
        >
          {{ $t(`${label}.next`) }}
        </Button>
      </div>
    </template>
    <Spin v-else :spinning="channels.loading">
      <Alert
        v-if="channels.failed"
        type="error"
        :message="$t('common.error.unknown')"
        show-icon
      >
        <template #action>
          <Button size="small" @click="channels.retry?.()">
            {{ $t(`${label}.retry`) }}
          </Button>
        </template>
      </Alert>
      <Empty
        v-if="
          !channels.loading &&
          !channels.failed &&
          channels.page.records.length === 0
        "
        :description="$t(`${label}.emptyChannels`)"
      />
      <ul class="m-0 list-none p-0">
        <li v-for="channel in channels.page.records" :key="channel.id">
          <Button
            type="link"
            :aria-expanded="activeChannel === channel.id"
            @click="expand(channel.id)"
          >
            {{ channel.name }}
          </Button>
          <div
            v-if="activeChannel === channel.id"
            class="ml-4 space-y-2 border-l pl-3"
          >
            <Spin :spinning="devices.loading">
              <Alert
                v-if="devices.failed"
                type="error"
                :message="$t('common.error.unknown')"
                show-icon
              >
                <template #action>
                  <Button size="small" @click="devices.retry?.()">
                    {{ $t(`${label}.retry`) }}
                  </Button>
                </template>
              </Alert>
              <Empty
                v-if="
                  !devices.loading &&
                  !devices.failed &&
                  devices.page.records.length === 0
                "
                :description="$t(`${label}.empty`)"
              />
              <div v-for="device in devices.page.records" :key="device.id">
                <Checkbox
                  :checked="selectedSet.has(device.id)"
                  @change="
                    (event) =>
                      toggle(device.id, device.name, event.target.checked)
                  "
                >
                  {{ device.name }}
                </Checkbox>
              </div>
            </Spin>
            <div
              v-if="
                devices.history.length > 0 ||
                devices.page.next_after_id !== null
              "
              class="flex gap-2"
            >
              <Button
                size="small"
                :disabled="devices.loading || devices.history.length === 0"
                @click="previous(devices, channel.id)"
              >
                {{ $t(`${label}.previous`) }}
              </Button>
              <Button
                size="small"
                :disabled="
                  devices.loading || devices.page.next_after_id === null
                "
                @click="next(devices, channel.id)"
              >
                {{ $t(`${label}.next`) }}
              </Button>
            </div>
          </div>
        </li>
      </ul>
      <div
        v-if="
          channels.history.length > 0 || channels.page.next_after_id !== null
        "
        class="flex gap-2"
      >
        <Button
          size="small"
          :disabled="channels.loading || channels.history.length === 0"
          @click="previous(channels, undefined)"
        >
          {{ $t(`${label}.previous`) }}
        </Button>
        <Button
          size="small"
          :disabled="channels.loading || channels.page.next_after_id === null"
          @click="next(channels, undefined)"
        >
          {{ $t(`${label}.next`) }}
        </Button>
      </div>
    </Spin>
  </section>
</template>
