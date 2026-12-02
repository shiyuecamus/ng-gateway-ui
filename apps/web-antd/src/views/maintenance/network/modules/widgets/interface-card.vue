<script lang="ts" setup>
import type { NetworkInterfaceSummary } from '@vben/types';

import { computed } from 'vue';

import { IconifyIcon } from '@vben/icons';
import { $t } from '@vben/locales';

import { Badge, Card, Tag, Tooltip, Typography } from 'ant-design-vue';

import { formatBytes, interfaceKindIcon, linkStateColor } from '../schemas';

const props = defineProps<{
  iface: NetworkInterfaceSummary;
}>();

const emit = defineEmits<{
  detail: [name: string];
}>();

const kindLabel = computed(() => {
  const map: Record<string, string> = {
    ethernet: $t('page.maintenance.network.typeEthernet'),
    wifi: $t('page.maintenance.network.typeWifi'),
    bridge: $t('page.maintenance.network.typeBridge'),
    vlan: $t('page.maintenance.network.typeVlan'),
    loopback: $t('page.maintenance.network.typeLoopback'),
    virtual: $t('page.maintenance.network.typeVirtual'),
    unknown: $t('page.maintenance.network.typeUnknown'),
  };
  return map[props.iface.kind] ?? props.iface.kind;
});

const stateLabel = computed(() => {
  const map: Record<string, string> = {
    up: $t('page.maintenance.network.linkUp'),
    down: $t('page.maintenance.network.linkDown'),
    dormant: $t('page.maintenance.network.linkDormant'),
    unknown: $t('page.maintenance.network.linkUnknown'),
  };
  return map[props.iface.link_state] ?? props.iface.link_state;
});

const primaryIp = computed(() => {
  const v4 = props.iface.ipv4?.addresses?.[0];
  if (v4) return `${v4.address}/${v4.prefix_length}`;
  const v6 = props.iface.ipv6?.addresses?.[0];
  if (v6) return `${v6.address}/${v6.prefix_length}`;
  return $t('page.maintenance.network.noIp');
});

const icon = computed(() => interfaceKindIcon(props.iface.kind));
const badgeColor = computed(() => linkStateColor(props.iface.link_state));
</script>

<template>
  <Card
    hoverable
    size="small"
    class="interface-card"
    @click="emit('detail', iface.name)"
  >
    <div class="flex items-start gap-3">
      <div class="flex flex-col items-center gap-1">
        <Badge :color="badgeColor" :dot="true">
          <div
            class="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10"
          >
            <IconifyIcon :icon="icon" class="size-5 text-primary" />
          </div>
        </Badge>
      </div>

      <div class="min-w-0 flex-1">
        <div class="mb-1 flex items-center gap-2">
          <Typography.Text strong class="truncate text-sm">
            {{ iface.display_name || iface.name }}
          </Typography.Text>
          <Tag
            :color="iface.link_state === 'up' ? 'success' : 'default'"
            size="small"
            class="!m-0"
          >
            {{ stateLabel }}
          </Tag>
          <Tag size="small" class="!m-0">{{ kindLabel }}</Tag>
        </div>

        <div class="text-xs text-gray-500">
          <div class="truncate">{{ primaryIp }}</div>
        </div>

        <div v-if="iface.mac_address" class="mt-0.5 text-xs text-gray-400">
          {{ iface.mac_address }}
        </div>

        <div
          v-if="iface.connected_ssid"
          class="mt-1 flex items-center text-xs text-blue-500"
        >
          <IconifyIcon icon="mdi:wifi" class="mr-1 size-3.5" />
          {{ $t('page.maintenance.network.connectedTo') }}:
          {{ iface.connected_ssid }}
          <span v-if="iface.signal_quality != null" class="ml-1 text-gray-400">
            ({{ iface.signal_quality }}%)
          </span>
        </div>

        <div
          v-if="iface.speed_mbps || iface.rx_bytes != null"
          class="mt-1 flex gap-3 text-xs text-gray-400"
        >
          <Tooltip
            v-if="iface.speed_mbps"
            :title="$t('page.maintenance.network.speed')"
          >
            <span>{{ iface.speed_mbps }} Mbps</span>
          </Tooltip>
          <Tooltip
            v-if="iface.rx_bytes != null"
            :title="$t('page.maintenance.network.rxBytes')"
          >
            <span>↓ {{ formatBytes(iface.rx_bytes) }}</span>
          </Tooltip>
          <Tooltip
            v-if="iface.tx_bytes != null"
            :title="$t('page.maintenance.network.txBytes')"
          >
            <span>↑ {{ formatBytes(iface.tx_bytes) }}</span>
          </Tooltip>
        </div>
      </div>
    </div>
  </Card>
</template>

<style scoped>
.interface-card {
  cursor: pointer;
  transition: all 0.2s;
}

.interface-card:hover {
  border-color: var(--ant-color-primary);
}
</style>
