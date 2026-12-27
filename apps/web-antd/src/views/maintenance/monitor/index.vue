<script lang="ts" setup>
import type {
  MonitorDeviceSnapshot,
  MonitorPointEntry,
  MonitorRow,
} from '@vben/types';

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
  total: 0,
});

const {
  status: connectionStatus,
  baselineAccepted,
  lastError,
  snapshots,
  updateHints,
  subscribe,
  unsubscribe,
  connect,
  disconnect,
} = useMonitorWs();

const { handleRequest } = useRequestHandler();

type MonitorRowMeta = Omit<MonitorRow, 'value'>;
const rowMetas = ref<MonitorRowMeta[]>([]);
const rowMetaIdSet = new Set<string>();

const gridOptions: VxeGridProps<MonitorRow> = {
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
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
    updateGridData();
  },
};

const [Grid, gridApi] = useVbenVxeGrid<MonitorRow>({
  gridOptions,
  gridEvents,
});

const statusText = computed(() => {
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

function buildRowMetasFromSnapshots(): MonitorRowMeta[] {
  const metas: MonitorRowMeta[] = [];

  const pushMeta = (
    snap: MonitorDeviceSnapshot,
    key: string,
    sourceType: MonitorRow['sourceType'],
    scope?: MonitorRow['scope'],
  ) => {
    const scopePart = scope ? `-${scope}` : '';
    metas.push({
      id: `${snap.deviceId}-${sourceType}${scopePart}-${key}`,
      deviceId: snap.deviceId,
      deviceName: snap.deviceName,
      key,
      sourceType,
      scope,
    });
  };

  for (const snap of snapshots.value.values()) {
    for (const k in snap.telemetry) pushMeta(snap, k, 'telemetry');
    for (const k in snap.clientAttributes)
      pushMeta(snap, k, 'attributes', 'client');
    for (const k in snap.sharedAttributes)
      pushMeta(snap, k, 'attributes', 'shared');
    for (const k in snap.serverAttributes)
      pushMeta(snap, k, 'attributes', 'server');
  }

  return metas;
}

const filteredMetas = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return rowMetas.value;
  return rowMetas.value.filter((m) => m.key.toLowerCase().includes(kw));
});

function rebuildRowMetaIdSet() {
  rowMetaIdSet.clear();
  for (const m of rowMetas.value) rowMetaIdSet.add(m.id);
}

function hydrateRow(meta: MonitorRowMeta): MonitorRow {
  const snap = snapshots.value.get(meta.deviceId);
  if (!snap) {
    return {
      ...meta,
      value: undefined,
    };
  }

  let entry: MonitorPointEntry | undefined;
  if (meta.sourceType === 'telemetry') {
    entry = snap.telemetry?.[meta.key];
  } else {
    switch (meta.scope) {
      case 'client': {
        entry = snap.clientAttributes?.[meta.key];
        break;
      }
      case 'server': {
        entry = snap.serverAttributes?.[meta.key];
        break;
      }
      case 'shared': {
        entry = snap.sharedAttributes?.[meta.key];
        break;
      }
      default: {
        entry =
          snap.clientAttributes?.[meta.key] ??
          snap.sharedAttributes?.[meta.key] ??
          snap.serverAttributes?.[meta.key];
      }
    }
  }

  return {
    ...meta,
    value: entry?.value,
    valueType: entry?.value_type,
    sourceQuality: entry?.source_quality.validity ?? 'unknown',
    sourceFacts: entry?.source_quality,
    timeFacts: entry?.time_quality,
    sourceMode: sourceMode(entry?.source_quality.test),
    timeValidity: entry?.time_quality?.validity ?? 'unknown',
    freshness:
      baselineAccepted.value && connectionStatus.value === 'connected'
        ? (entry?.freshness ?? 'unknown')
        : 'stale',
    sourceTime: entry?.source_time,
    sourceTimeStatus: entry?.source_time_status,
    receivedTime: entry?.received_time,
    stateChangedAt: entry?.state_changed_at,
    protocolTime: entry?.protocol_time,
    dataTime: entry?.data_time,
  };
}

function sourceMode(
  test: boolean | null | undefined,
): MonitorRow['sourceMode'] {
  if (test === true) return 'test';
  if (test === false) return 'normal';
  return 'unknown';
}

function updateGridData() {
  const allRows = filteredMetas.value;
  pager.value.total = allRows.length;
  let { currentPage, pageSize } = pager.value;

  const maxPage =
    allRows.length === 0
      ? 1
      : Math.max(1, Math.ceil(allRows.length / pageSize));
  if (currentPage > maxPage) {
    currentPage = maxPage;
    pager.value.currentPage = maxPage;
  }

  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;

  const pageRows = allRows
    .slice(startIndex, endIndex)
    .map((row) => hydrateRow(row));

  gridApi.setGridOptions({
    data: pageRows,
    pagerConfig: {
      ...gridOptions.pagerConfig,
      currentPage,
      pageSize,
      total: pager.value.total,
    },
  });
}

watch(
  keyword,
  (newKeyword, oldKeyword) => {
    if (newKeyword !== oldKeyword) pager.value.currentPage = 1;
    updateGridData();
  },
  { flush: 'post' },
);

watch(
  snapshots,
  () => {
    if (rowMetas.value.length === 0 && snapshots.value.size > 0) {
      rowMetas.value = buildRowMetasFromSnapshots();
      rebuildRowMetaIdSet();
    }
    updateGridData();
  },
  {
    flush: 'post',
  },
);

watch(
  updateHints,
  (hints) => {
    if (!hints || hints.length === 0) return;

    if (
      hints.some(
        (hint) => hint.fullReplace || (hint.removedKeys?.length ?? 0) > 0,
      )
    ) {
      rowMetas.value = buildRowMetasFromSnapshots();
      rebuildRowMetaIdSet();
      updateGridData();
      return;
    }

    let added = 0;
    for (const hint of hints) {
      const snap = snapshots.value.get(hint.deviceId);
      if (!snap) continue;

      const sourceType: MonitorRow['sourceType'] =
        hint.dataType === 'telemetry' ? 'telemetry' : 'attributes';
      const scopePart = hint.scope ? `-${hint.scope}` : '';

      for (const key of hint.keys) {
        const id = `${hint.deviceId}-${sourceType}${scopePart}-${key}`;
        if (rowMetaIdSet.has(id)) continue;

        rowMetaIdSet.add(id);
        rowMetas.value.push({
          id,
          deviceId: hint.deviceId,
          deviceName: snap.deviceName,
          key,
          sourceType,
          scope: hint.scope,
        });
        added++;
      }
    }

    if (added > 0) updateGridData();
  },
  { flush: 'post' },
);

async function loadChannels() {
  await handleRequest(
    () => fetchChannelList({ sort_by: 'name', sort_order: 'asc' }),
    (resp) => {
      channelOptions.value = resp ?? [];
    },
  );
}

async function loadDevices() {
  if (!selectedChannelId.value) {
    deviceOptions.value = [];
    return;
  }
  await handleRequest(
    () =>
      getSubDevicesById(selectedChannelId.value!, {
        sort_by: 'device_name',
        sort_order: 'asc',
      }),
    (resp) => {
      deviceOptions.value = resp ?? [];
    },
  );
}

watch(selectedChannelId, async () => {
  selectedDeviceId.value = undefined;
  unsubscribe();
  rowMetas.value = [];
  rowMetaIdSet.clear();
  await loadDevices();
});

watch(
  selectedDeviceId,
  (id) => {
    if (!id) {
      unsubscribe();
      rowMetas.value = [];
      rowMetaIdSet.clear();
      return;
    }
    connect();
    rowMetas.value = [];
    rowMetaIdSet.clear();
    pager.value.currentPage = 1;
    subscribe([id], selectedChannelId.value);
  },
  { deep: true },
);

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
        <Button size="small" @click="connect">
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
        <Tag :color="statusColor" class="text-[13px]">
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
