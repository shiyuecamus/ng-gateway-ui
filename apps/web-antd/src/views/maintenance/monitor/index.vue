<script lang="ts" setup>
import type { MonitorRow } from '@vben/types/monitor';

import type { VxeGridListeners, VxeGridProps } from '#/adapter/vxe-table';
import type { ChannelDetailView } from '#/api/generated/channel-detail-view';
import type { DeviceDetailView } from '#/api/generated/device-detail-view';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

import { Page } from '@vben/common-ui';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';

import { Alert, Button, Input, Select, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { fetchChannelList, getSubDevicesById } from '#/api/core/channel';
import { useMonitorWs } from '#/shared/composables/use-monitor-ws';

import { useMonitorColumns } from './modules/schemas';
import SampleQuality from './modules/widgets/sample-quality.vue';

const channelOptions = ref<ChannelDetailView[]>([]);
const deviceOptions = ref<DeviceDetailView[]>([]);
const selectedChannelId = ref<number | undefined>();
const selectedDeviceId = ref<number | undefined>();
const keyword = ref('');
const qualityDetailRowId = ref<string>();

const pager = ref({
  currentPage: 1,
  pageSize: 20,
});

const {
  status: connectionStatus,
  awaitingSamples,
  baselineAccepted,
  lastError,
  snapshots,
  matched,
  catchingUp,
  subscribe,
  unsubscribe,
  connect,
  disconnect,
} = useMonitorWs();

const { handleRequest } = useRequestHandler();

const gridOptions: VxeGridProps<MonitorRow> = {
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    pageSizes: [20, 100, 500],
    layouts: [
      'Total',
      'Sizes',
      'Home',
      'PrevPage',
      'Number',
      'NextPage',
      'End',
      'FullJump',
    ],
  },
  toolbarConfig: {
    custom: true,
    refresh: false,
    zoom: true,
  },
  columns: useMonitorColumns(),
};

const gridEvents: VxeGridListeners<MonitorRow> = {
  pageChange({ currentPage, pageSize }) {
    qualityDetailRowId.value = undefined;
    pager.value.currentPage = currentPage;
    pager.value.pageSize = pageSize;
    subscribePage();
  },
};

const [Grid, gridApi] = useVbenVxeGrid<MonitorRow>({
  gridOptions,
  gridEvents,
});

const displayState = computed(() => {
  if (!selectedDeviceId.value) return connectionStatus.value;
  if (
    lastError.value &&
    [
      'stream_item_too_large',
      'stream_transfer_expired',
      'stream_transfer_limit',
    ].includes(lastError.value.code)
  )
    return 'unavailable';
  if (connectionStatus.value !== 'connected') return 'invalid';
  if (lastError.value?.code === 'stream_coverage_gap') return 'invalid';
  if (!baselineAccepted.value) return 'loading';
  if (awaitingSamples.value > 0) return 'awaitingSamples';
  return catchingUp.value ? 'catchingUp' : 'synchronized';
});
const statusText = computed(() => {
  if (selectedDeviceId.value)
    return $t(`page.monitor.realtime.status.${displayState.value}`, {
      count: awaitingSamples.value,
    });
  switch (connectionStatus.value) {
    case 'connected': {
      return $t('page.monitor.realtime.status.connected');
    }
    case 'connecting': {
      return $t('page.monitor.realtime.status.connecting');
    }
    case 'reconnecting': {
      return $t('page.monitor.realtime.status.reconnecting');
    }
    default: {
      return $t('page.monitor.realtime.status.disconnected');
    }
  }
});

const statusColor = computed(() => {
  if (displayState.value === 'invalid' || displayState.value === 'unavailable')
    return 'warning';
  if (
    displayState.value === 'loading' ||
    displayState.value === 'catchingUp' ||
    displayState.value === 'awaitingSamples'
  )
    return 'processing';
  switch (connectionStatus.value) {
    case 'connected': {
      return 'success';
    }
    case 'connecting': {
      return 'processing';
    }
    case 'reconnecting': {
      return 'warning';
    }
    default: {
      return 'default';
    }
  }
});

function filterSelectOption(input: string, option?: { label?: string }) {
  return option?.label?.toLowerCase().includes(input.toLowerCase()) ?? false;
}

function rows(): MonitorRow[] {
  const snap =
    selectedDeviceId.value && snapshots.value.get(selectedDeviceId.value);
  if (
    !snap ||
    !baselineAccepted.value ||
    connectionStatus.value !== 'connected'
  )
    return [];
  const result: MonitorRow[] = [];
  for (const [, page] of [...snap.pages].toSorted(
    ([left], [right]) => left - right,
  )) {
    for (const [slot, { scope, sample: entry }] of [...page].toSorted(
      ([left], [right]) => left - right,
    )) {
      result.push({
        deviceId: snap.deviceId,
        deviceName: snap.deviceName,
        id: `${snap.deviceId}-${slot}-${entry.point_id}`,
        key: entry.point_key,
        sourceType: scope === 'telemetry' ? 'telemetry' : 'attributes',
        scope: scope === 'telemetry' ? undefined : scope,
        value: entry.value,
        valueType: entry.value_type,
        updateKind: entry.update_kind,
        sourceQuality: entry.source_quality.validity,
        sourceFacts: entry.source_quality,
        timeFacts: entry.time_quality,
        sourceMode: sourceMode(entry.source_quality.test),
        timeValidity: entry.time_quality?.validity ?? 'unknown',
        freshness: entry.freshness,
        sourceTime: entry.source_time,
        sourceTimeStatus: entry.source_time_status,
        receivedTime: entry.received_time,
        stateChangedAt: entry.state_changed_at,
        protocolTime: entry.protocol_time,
        dataTime: entry.data_time,
      });
    }
  }
  return result;
}

function sourceMode(
  test: boolean | null | undefined,
): MonitorRow['sourceMode'] {
  if (test === true) return 'test';
  if (test === false) return 'normal';
  return 'unknown';
}

function subscribePage() {
  const id = selectedDeviceId.value;
  if (!id) return;
  const { currentPage, pageSize } = pager.value;
  subscribe(id, selectedChannelId.value, {
    kind: 'page',
    limit: pageSize,
    offset: (currentPage - 1) * pageSize,
    query: keyword.value.trim(),
  });
  if (connectionStatus.value === 'disconnected') connect();
}

watch(keyword, (_value, _old, cleanup) => {
  pager.value.currentPage = 1;
  if (!selectedDeviceId.value) return;
  unsubscribe();
  const timer = setTimeout(subscribePage, 250);
  cleanup(() => clearTimeout(timer));
});

watch(
  [snapshots, matched, connectionStatus],
  () => {
    const { currentPage, pageSize } = pager.value;
    const maxPage = Math.max(1, Math.ceil(matched.value / pageSize));
    if (baselineAccepted.value && currentPage > maxPage) {
      pager.value.currentPage = maxPage;
      subscribePage();
      return;
    }
    gridApi.setGridOptions({
      data: rows(),
      pagerConfig: {
        ...gridOptions.pagerConfig,
        currentPage,
        pageSize,
        total: matched.value,
      },
    });
  },
  { flush: 'pre' },
);

async function loadChannels() {
  await handleRequest(
    () => fetchChannelList({ sort_by: 'name', sort_order: 'asc' }),
    (resp) => {
      channelOptions.value = resp ?? [];
    },
  );
}

watch(selectedChannelId, async (id, _, cleanup) => {
  selectedDeviceId.value = undefined;
  deviceOptions.value = [];
  if (!id) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  await handleRequest(
    () =>
      getSubDevicesById(
        id,
        { sort_by: 'device_name', sort_order: 'asc' },
        controller.signal,
      ),
    (resp) => {
      if (!controller.signal.aborted && selectedChannelId.value === id)
        deviceOptions.value = resp ?? [];
    },
  );
});

watch(selectedDeviceId, (id) => {
  pager.value.currentPage = 1;
  if (!id) {
    unsubscribe();
    return;
  }
  subscribePage();
});
onBeforeUnmount(() => {
  unsubscribe();
  disconnect();
});

onMounted(async () => {
  await nextTick();
  await loadChannels();
});

watch([selectedChannelId, selectedDeviceId, keyword], () => {
  qualityDetailRowId.value = undefined;
});
</script>

<template>
  <Page auto-content-height>
    <Alert
      v-if="lastError"
      class="mb-3"
      type="warning"
      show-icon
      :message="lastError.message"
    >
      <template #action>
        <Button
          v-if="
            ![
              'stream_item_too_large',
              'permission_revoked',
              'invalid_stream_request',
            ].includes(lastError.code)
          "
          size="small"
          @click="subscribePage"
        >
          {{ $t('authentication.retryStream') }}
        </Button>
      </template>
    </Alert>
    <Grid>
      <template #sourceQuality="{ row }">
        <SampleQuality
          :row="row"
          :open="qualityDetailRowId === row.id"
          @update:open="qualityDetailRowId = $event ? row.id : undefined"
        />
      </template>
      <template #toolbar-actions>
        <Tag
          :color="statusColor"
          class="text-[13px]"
          :data-stream-state="displayState"
          :data-stream-version="
            selectedDeviceId
              ? snapshots.get(selectedDeviceId)?.version
              : undefined
          "
        >
          {{ statusText }}
        </Tag>
      </template>
      <template #toolbar-tools>
        <div class="flex w-full flex-wrap items-center gap-3">
          <Select
            v-model:value="selectedChannelId"
            :allow-clear="true"
            :show-search="true"
            :filter-option="filterSelectOption"
            :options="
              channelOptions.map((c) => ({
                label: c.name,
                value: c.id,
              }))
            "
            class="w-full min-w-0 sm:w-52"
            :aria-label="$t('page.monitor.realtime.channel')"
            :placeholder="$t('page.monitor.realtime.channel')"
          />
          <Select
            v-model:value="selectedDeviceId"
            :allow-clear="true"
            :disabled="!selectedChannelId"
            :show-search="true"
            :filter-option="filterSelectOption"
            :options="
              deviceOptions.map((d) => ({
                label: d.device_name,
                value: d.id,
              }))
            "
            class="w-full min-w-0 sm:w-72"
            :aria-label="$t('page.monitor.realtime.device')"
            :placeholder="$t('page.monitor.realtime.device')"
          />
          <Input
            v-model:value="keyword"
            :aria-label="$t('page.monitor.realtime.searchPlaceholder')"
            :placeholder="$t('page.monitor.realtime.searchPlaceholder')"
            class="w-full min-w-0 sm:w-64"
            allow-clear
          />
        </div>
      </template>
    </Grid>
  </Page>
</template>
