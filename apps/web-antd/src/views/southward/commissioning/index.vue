<script setup lang="ts">
import type { Protocol } from './workspace';

import type { ChannelDetailView } from '#/api/generated/channel-list-view';
import type { RestoreRequest } from '#/api/generated/commissioning-create-request';
import type { CommissioningDraftView } from '#/api/generated/commissioning-draft-view';
import type { DraftListItem } from '#/api/generated/commissioning-list-view';
import type { CommissioningOptionsView } from '#/api/generated/commissioning-options-view';
import type { DeviceDetailView } from '#/api/generated/device-list-view';

import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';
import { useUserStore } from '@vben/stores';

import { Alert, Button, Card, Empty, Select, Spin, Tag } from 'ant-design-vue';

import { fetchChannelList, getSubDevicesById } from '#/api/core/channel';
import { commissioning } from '#/api/core/commissioning';
import { requestId } from '#/shared/request-id';

import Capacity from './capacity.vue';
import DraftWorkspace from './draft-workspace.vue';
import Versions from './versions.vue';
import { family, summary, timestamp, titles, tr } from './workspace';

defineOptions({ name: 'DeviceCommissioning' });
const route = useRoute();
const router = useRouter();
const user = useUserStore();
const owner = computed(() => user.userInfo?.id);
const options = shallowRef<CommissioningOptionsView>();
const channels = shallowRef<ChannelDetailView[]>([]);
const devices = shallowRef<DeviceDetailView[]>([]);
const recent = shallowRef<DraftListItem[]>([]);
const editable = ref(false);
const stack = shallowRef<string[]>([]);
const cursor = ref<null | string>(null);
const listing = ref(false);
const listError = ref('');
const epoch = ref(0);
watch(
  [owner, () => route.query.draft, editable, stack, epoch],
  async ([account, draft, all, positions], _, cleanup) => {
    const controller = new AbortController();
    cleanup(() => controller.abort());
    recent.value = [];
    cursor.value = null;
    listError.value = '';
    if (!account || draft) {
      listing.value = false;
      return;
    }
    listing.value = true;
    try {
      const result = await commissioning.drafts(
        { scope: all ? 'editable' : 'recent', cursor: positions.at(-1) },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      recent.value = result.items;
      cursor.value = result.cursor;
    } catch (error_) {
      if (!controller.signal.aborted) listError.value = summary(error_);
    } finally {
      if (!controller.signal.aborted) listing.value = false;
    }
  },
  { immediate: true },
);
function list(all: boolean) {
  stack.value = [];
  editable.value = all;
}
watch(owner, () => list(false), { flush: 'sync' });
const initial = shallowRef<CommissioningDraftView>();
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const channelId = ref<number>();
const deviceId = ref<number>();
const protocol = ref<Protocol>('opcua');
const selected = computed(() =>
  channels.value.find((c) => c.id === channelId.value),
);
const driverName = computed(
  () => family(selected.value?.driver_type) ?? protocol.value,
);
const possible = computed(
  () =>
    options.value?.drivers.filter((v) => v.protocol === driverName.value) ?? [],
);
const protocols = Object.keys(titles) as Protocol[];
const entry = computed(() =>
  typeof route.query.draft === 'string' ? route.query.draft : '',
);
const path = '/southward/commissioning';
let generation = 0;
let createKey = '';
let previousIntent = '';
let originalDevice: number | undefined;
function open(draft: string) {
  void router.push({ path, query: { draft } });
}
function home() {
  void router.push({ path });
}

watch(
  [
    entry,
    owner,
    epoch,
    () => route.query.channel_id,
    () => route.query.device_id,
  ],
  async ([id, account], _, cleanup) => {
    const token = ++generation;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    initial.value = undefined;
    error.value = '';
    options.value = undefined;
    channels.value = [];
    channelId.value = undefined;
    deviceId.value = undefined;
    devices.value = [];
    saving.value = false;
    loading.value = true;
    originalDevice = undefined;
    if (!account) return;
    try {
      const policy = await commissioning.options(controller.signal);
      if (token !== generation || controller.signal.aborted) return;
      options.value = policy;
      if (id) {
        const snapshot = await commissioning.detail(id, controller.signal);
        if (token !== generation || controller.signal.aborted) return;
        if (snapshot.draft_id !== id) throw new Error(tr('stale'));
        initial.value = snapshot;
        return;
      }
      const records = await fetchChannelList(
        { sort_by: 'name', sort_order: 'asc' },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      channels.value = records.filter((c) => !!family(c.driver_type));
      if (route.query.channel_id) {
        const row = channels.value.find(
          (c) => c.id === Number(route.query.channel_id),
        );
        if (!row) throw new Error(tr('noDriver'));
        protocol.value = family(row.driver_type)!;
        originalDevice = Number(route.query.device_id) || undefined;
        channelId.value = row.id;
      }
    } catch (error_) {
      if (!controller.signal.aborted) error.value = summary(error_);
    } finally {
      if (token === generation) loading.value = false;
    }
  },
  { immediate: true },
);

watch(channelId, async (id, _, cleanup) => {
  const controller = new AbortController();
  cleanup(() => controller.abort());
  deviceId.value = undefined;
  devices.value = [];
  if (!id) return;
  try {
    const list = await getSubDevicesById(
      id,
      { sort_by: 'device_name', sort_order: 'asc' },
      controller.signal,
    );
    if (controller.signal.aborted || channelId.value !== id) return;
    devices.value = list;
    if (originalDevice) {
      const object = list.find((row) => row.id === originalDevice);
      originalDevice = undefined;
      if (!object) throw new Error(tr('deviceGone'));
      deviceId.value = object.id;
    }
  } catch (error_) {
    if (!controller.signal.aborted) error.value = summary(error_);
  }
});

async function create(restore?: RestoreRequest) {
  if (
    restore &&
    (!channelId.value || deviceId.value || !options.value?.publish)
  )
    return;
  if (saving.value || loading.value || !options.value?.edit) return;
  const device = devices.value.find((d) => d.id === deviceId.value);
  if (deviceId.value && !device) {
    error.value = tr('deviceGone');
    return;
  }
  const value = {
    restore,
    protocol: driverName.value,
    channel_id: channelId.value,
    device_id: deviceId.value,
    devices: device
      ? [
          {
            local_ref: `device-${device.id}`,
            device_id: device.id,
            name: device.device_name,
            device_type: device.device_type,
            driver_config: device.driver_config,
          },
        ]
      : [],
  };
  const text = JSON.stringify(value);
  if (previousIntent !== text) {
    previousIntent = text;
    createKey = requestId();
  }
  const token = generation;
  saving.value = true;
  error.value = '';
  try {
    const result = await commissioning.create({
      ...value,
      request_id: createKey,
    });
    if (token !== generation) return;
    createKey = '';
    previousIntent = '';
    open(result.draft_id);
  } catch (error_) {
    if (token === generation) error.value = summary(error_);
  } finally {
    if (token === generation) saving.value = false;
  }
}
</script>

<template>
  <Page auto-content-height>
    <div class="commission-root">
      <Alert v-if="error" class="mb-3" type="error" show-icon :message="error">
        <template #action>
          <Button size="small" @click="epoch++">
            {{ tr('reload') }}
          </Button>
          <Button v-if="entry" size="small" @click="home">
            {{ tr('back') }}
          </Button>
        </template>
      </Alert>
      <Spin v-if="loading" class="w-full py-16" />
      <DraftWorkspace
        v-else-if="initial && options"
        :key="initial.draft_id"
        :initial="initial"
        :options="options"
        @home="home"
      />
      <template v-else-if="!entry && options">
        <header class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-semibold">{{ tr('title') }}</h1>
            <p class="mt-1 text-sm text-muted-foreground">{{ tr('intro') }}</p>
          </div>
          <Button @click="epoch++">
            <IconifyIcon icon="lucide:refresh-cw" />{{ tr('reload') }}
          </Button>
        </header>
        <div
          class="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(22rem,2fr)]"
        >
          <Card :title="tr('start')" data-testid="start-commissioning">
            <label class="setup-label">{{ tr('scope') }}</label>
            <Select
              v-model:value="channelId"
              show-search
              allow-clear
              option-filter-prop="label"
              class="w-full"
              :aria-label="tr('scope')"
              :placeholder="tr('newChannel')"
              :options="
                channels.map((row) => ({
                  value: row.id,
                  label: `${row.name} · ${titles[family(row.driver_type)!]}`,
                }))
              "
            />
            <template v-if="channelId">
              <label class="setup-label mt-4">{{ tr('device') }}</label>
              <Select
                v-model:value="deviceId"
                show-search
                allow-clear
                option-filter-prop="label"
                :disabled="devices.length === 0"
                class="w-full"
                :placeholder="
                  devices.length > 0 ? tr('newDevice') : tr('noDevices')
                "
                :aria-label="tr('device')"
                :options="
                  devices.map((row) => ({
                    value: row.id,
                    label: row.device_name,
                  }))
                "
              />
            </template>
            <div class="my-5 grid gap-3 md:grid-cols-3">
              <button
                v-for="item of protocols"
                :key="item"
                type="button"
                class="protocol-option"
                :data-testid="`protocol-${item}`"
                :aria-pressed="driverName === item"
                :disabled="!!channelId"
                @click="protocol = item"
              >
                <IconifyIcon
                  class="mb-3 size-6 text-primary"
                  :icon="
                    item === 'iec61850'
                      ? 'lucide:files'
                      : item === 'opcua'
                        ? 'lucide:network'
                        : 'mdi:radio-tower'
                  "
                />
                <IconifyIcon
                  v-if="driverName === item"
                  icon="lucide:circle-check"
                  class="absolute right-3 top-3 size-5"
                  aria-hidden="true"
                  data-testid="active-protocol"
                />
                <strong>{{ titles[item] }}</strong>
                <span>{{ tr(`family.${item}`) }}</span>
              </button>
            </div>
            <Alert
              v-if="possible.length === 0"
              type="info"
              show-icon
              :message="tr('offlineFirst')"
            />
            <Alert
              v-else-if="selected?.status === 0"
              type="info"
              show-icon
              :message="tr('liveOnly')"
            />
            <p class="my-4 text-xs text-muted-foreground">
              {{ tr('draftOnly') }}
            </p>
            <Button
              :disabled="!options.edit"
              type="primary"
              :loading="saving"
              data-testid="create-draft"
              @click="create()"
            >
              {{ tr('create') }} <IconifyIcon icon="lucide:arrow-right" />
            </Button>
            <Versions
              v-if="options.publish && options.edit && channelId && !deviceId"
              :key="channelId"
              :channel="channelId"
              :saving="saving"
              @restore="create"
            />
          </Card>
          <Card :title="tr('recent')">
            <div
              class="mb-3 flex flex-wrap gap-2"
              role="group"
              :aria-label="tr('recent')"
            >
              <Button
                :aria-pressed="!editable"
                :type="editable ? 'default' : 'primary'"
                data-testid="recent-records"
                @click="list(false)"
              >
                {{ tr('recentRecords') }}
              </Button>
              <Button
                :aria-pressed="editable"
                :type="editable ? 'primary' : 'default'"
                data-testid="all-drafts"
                @click="list(true)"
              >
                {{ tr('allDrafts') }}
              </Button>
            </div>
            <Alert
              v-if="listError"
              type="warning"
              :message="listError"
              show-icon
            />
            <Spin v-else-if="listing" />
            <Empty v-else-if="recent.length === 0" :description="tr('empty')" />
            <div v-else class="max-h-[58vh] divide-y overflow-y-auto">
              <button
                v-for="item in recent"
                :key="item.draft_id"
                :data-testid="`draft-${item.draft_id}`"
                type="button"
                class="recent"
                @click="open(item.draft_id)"
              >
                <span class="flex justify-between gap-3">
                  <strong class="truncate">
                    {{ item.name || tr('unnamed') }}
                  </strong>
                  <Tag>
                    {{ titles[item.protocol] }}
                  </Tag>
                </span>
                <span
                  class="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground"
                >
                  <span>
                    {{ tr('revision', { rev: item.draft_rev }) }}
                  </span>
                  <span v-if="item.restored_from">
                    {{ tr('reverted', { revision: item.restored_from }) }}
                  </span>
                  <span v-else>{{
                    tr('chosen', { count: item.selected })
                  }}</span>
                  <strong v-if="item.change_id" class="text-primary">{{
                    tr('committedDraft')
                  }}</strong>
                  <span v-else>{{
                    tr('expires', { time: timestamp(item.expires_ms) })
                  }}</span>
                </span>
              </button>
            </div>
            <footer
              v-if="editable && (cursor || stack.length > 0)"
              class="mt-3 flex items-center justify-between gap-2"
            >
              <Button
                data-testid="previous-drafts"
                :disabled="listing || stack.length === 0"
                @click="stack = stack.slice(0, -1)"
              >
                {{ tr('previous') }}
              </Button>
              <span>{{ tr('draftPage', { number: stack.length + 1 }) }}</span>
              <Button
                data-testid="next-drafts"
                :disabled="listing || !cursor"
                @click="cursor && (stack = [...stack, cursor])"
              >
                {{ tr('next') }}
              </Button>
            </footer>
          </Card>
        </div>
        <Capacity :snapshot="options.capacity" />
      </template>
    </div>
  </Page>
</template>

<style scoped>
.commission-root {
  max-width: 1760px;
  padding-bottom: 24px;
  margin-inline: auto;
}

.protocol-option {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 18px;
  text-align: left;
  border: 1px solid hsl(var(--border));
  border-radius: 9px;
}

.protocol-option:enabled[aria-pressed='false']:hover {
  background: hsl(var(--muted) / 50%);
}

.protocol-option:focus-visible {
  outline: 2px solid hsl(var(--foreground));
  outline-offset: 3px;
}

.protocol-option[aria-pressed='true'] {
  background: hsl(var(--primary) / 8%);
  border-color: hsl(var(--primary));
  box-shadow: inset 0 0 0 1px hsl(var(--primary));
}

.protocol-option:disabled[aria-pressed='false'] {
  opacity: 0.46;
}

.protocol-option span {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: hsl(var(--muted-foreground));
}

.recent {
  display: block;
  width: 100%;
  padding: 14px 6px;
  text-align: left;
}

.recent:hover {
  background: hsl(var(--muted));
}

.setup-label {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 500;
}
</style>
