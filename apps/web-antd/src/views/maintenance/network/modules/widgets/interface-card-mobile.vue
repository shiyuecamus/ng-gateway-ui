<script lang="ts" setup>
import type { NetworkInterfaceSummary } from '@vben/types';

import { computed, useId } from 'vue';

import { IconifyIcon } from '@vben/icons';
import { $t } from '@vben/locales';

import { Button, Tag, theme } from 'ant-design-vue';

import { formatBytes, interfaceKindIcon, linkStateColor } from '../schemas';

const props = defineProps<{
  expanded: boolean;
  iface: NetworkInterfaceSummary;
}>();
const emit = defineEmits<{
  detail: [name: string];
  toggle: [];
}>();
const { token } = theme.useToken();
const detailsId = useId();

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
  <div
    class="mobile-iface-card"
    :style="{
      borderColor: expanded ? token.colorPrimary : token.colorBorderSecondary,
    }"
  >
    <!-- Collapsed header row (always visible, tappable) -->
    <Button
      type="text"
      block
      :aria-expanded="expanded"
      :aria-controls="detailsId"
      :aria-label="iface.display_name || iface.name"
      class="!flex !h-auto items-center gap-3 !whitespace-normal !px-3 !py-3 !text-left"
      @click="emit('toggle')"
    >
      <span
        class="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        :style="{ backgroundColor: `${badgeColor}15` }"
      >
        <IconifyIcon
          :icon="icon"
          class="size-[18px]"
          :style="{ color: badgeColor }"
        />
        <span
          class="absolute -right-0.5 -top-0.5 block h-2.5 w-2.5 rounded-full border-2 border-white"
          :style="{ backgroundColor: badgeColor }"
        ></span>
      </span>

      <span class="min-w-0 flex-1">
        <span class="flex items-center gap-1.5">
          <span class="truncate text-sm font-medium">
            {{ iface.display_name || iface.name }}
          </span>
          <Tag
            :color="iface.link_state === 'up' ? 'success' : 'default'"
            size="small"
            class="!m-0 !text-[11px]"
          >
            {{
              iface.link_state === 'up'
                ? $t('page.maintenance.network.linkUp')
                : $t('page.maintenance.network.linkDown')
            }}
          </Tag>
        </span>
        <span class="block truncate text-xs text-muted-foreground">
          {{ primaryIp }}
        </span>
      </span>

      <IconifyIcon
        icon="mdi:chevron-down"
        class="size-5 shrink-0 text-gray-400 transition-transform duration-200"
        :class="{ 'rotate-180': expanded }"
      />
    </Button>

    <!-- Expanded detail area -->
    <div
      v-if="expanded"
      :id="detailsId"
      class="border-t px-3 pb-3 pt-2"
      :style="{ borderColor: token.colorBorderSecondary }"
    >
      <div class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        <div>
          <span class="text-gray-400">{{
            $t('page.maintenance.network.type')
          }}</span>
          <div>{{ kindLabel }}</div>
        </div>
        <div>
          <span class="text-gray-400">{{
            $t('page.maintenance.network.macAddress')
          }}</span>
          <div class="break-all">{{ iface.mac_address || '—' }}</div>
        </div>

        <div v-if="iface.connected_ssid" class="col-span-2">
          <span class="text-gray-400">{{
            $t('page.maintenance.network.connectedTo')
          }}</span>
          <div class="flex items-center gap-1">
            <IconifyIcon icon="mdi:wifi" class="size-3.5 text-blue-500" />
            <span>{{ iface.connected_ssid }}</span>
            <span v-if="iface.signal_quality != null" class="text-gray-400">
              ({{ iface.signal_quality }}%)
            </span>
          </div>
        </div>

        <div v-if="iface.speed_mbps">
          <span class="text-gray-400">{{
            $t('page.maintenance.network.speed')
          }}</span>
          <div>{{ iface.speed_mbps }} Mbps</div>
        </div>

        <template v-if="iface.rx_bytes != null || iface.tx_bytes != null">
          <div>
            <span class="text-gray-400">
              {{ `↓ ${$t('page.maintenance.network.rxBytes')}` }}
            </span>
            <div>{{ formatBytes(iface.rx_bytes) }}</div>
          </div>
          <div>
            <span class="text-gray-400">
              {{ `↑ ${$t('page.maintenance.network.txBytes')}` }}
            </span>
            <div>{{ formatBytes(iface.tx_bytes) }}</div>
          </div>
        </template>
      </div>

      <div class="mt-2 flex justify-end">
        <Button
          size="small"
          type="link"
          @click.stop="emit('detail', iface.name)"
        >
          {{ $t('page.maintenance.network.viewDetail') }}
        </Button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mobile-iface-card {
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: 8px;
  transition: border-color 0.2s;
}
</style>
