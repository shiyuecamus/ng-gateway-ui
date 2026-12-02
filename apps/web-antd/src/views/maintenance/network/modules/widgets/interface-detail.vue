<script lang="ts" setup>
import type { NetworkInterfaceDetail } from '@vben/types';

import { computed } from 'vue';

import { $t } from '@vben/locales';

import { Descriptions, Drawer, Spin, Tag } from 'ant-design-vue';

import { formatBytes } from '../schemas';

const props = defineProps<{
  detail: NetworkInterfaceDetail | null;
  isMobile: boolean;
  loading: boolean;
  open: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const title = computed(
  () =>
    `${$t('page.maintenance.network.detailTitle')} — ${props.detail?.display_name || props.detail?.name || ''}`,
);

const drawerWidth = computed(() => (props.isMobile ? '100%' : 520));
const labelWidth = computed(() => (props.isMobile ? '110px' : '140px'));
</script>

<template>
  <Drawer
    :open="open"
    :title="title"
    :width="drawerWidth"
    :placement="isMobile ? 'bottom' : 'right'"
    :height="isMobile ? '85%' : undefined"
    :class="{ 'mobile-drawer': isMobile }"
    @close="emit('update:open', false)"
  >
    <Spin :spinning="loading">
      <Descriptions
        v-if="detail"
        bordered
        size="small"
        :column="1"
        :label-style="{ width: labelWidth }"
      >
        <Descriptions.Item
          :label="$t('page.maintenance.network.interfaceName')"
        >
          {{ detail.name }}
        </Descriptions.Item>
        <Descriptions.Item :label="$t('page.maintenance.network.status')">
          <Tag :color="detail.link_state === 'up' ? 'success' : 'default'">
            {{ detail.link_state }}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item :label="$t('page.maintenance.network.macAddress')">
          <span class="break-all">{{ detail.mac_address || '—' }}</span>
        </Descriptions.Item>

        <Descriptions.Item
          v-if="detail.ipv4?.addresses?.length"
          :label="`${$t('page.maintenance.network.ipAddress')} (IPv4)`"
        >
          <div
            v-for="addr in detail.ipv4.addresses"
            :key="addr.address"
            class="break-all"
          >
            {{ addr.address }}/{{ addr.prefix_length }}
          </div>
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.ipv4?.gateway"
          :label="`${$t('page.maintenance.network.gateway')} (IPv4)`"
        >
          {{ detail.ipv4.gateway }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.ipv4?.dns?.length"
          :label="`${$t('page.maintenance.network.dnsServers')} (IPv4)`"
        >
          <span class="break-all">{{ detail.ipv4.dns.join(', ') }}</span>
        </Descriptions.Item>

        <Descriptions.Item
          v-if="detail.ipv6?.addresses?.length"
          :label="`${$t('page.maintenance.network.ipAddress')} (IPv6)`"
        >
          <div
            v-for="addr in detail.ipv6.addresses"
            :key="addr.address"
            class="break-all"
          >
            {{ addr.address }}/{{ addr.prefix_length }}
          </div>
        </Descriptions.Item>

        <Descriptions.Item
          v-if="detail.driver"
          :label="$t('page.maintenance.network.driver')"
        >
          {{ detail.driver }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.firmware_version"
          :label="$t('page.maintenance.network.firmware')"
        >
          {{ detail.firmware_version }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.mtu"
          :label="$t('page.maintenance.network.mtu')"
        >
          {{ detail.mtu }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.speed_mbps"
          :label="$t('page.maintenance.network.speed')"
        >
          {{ detail.speed_mbps }} Mbps
        </Descriptions.Item>

        <Descriptions.Item
          v-if="detail.rx_bytes != null"
          :label="$t('page.maintenance.network.rxBytes')"
        >
          {{ formatBytes(detail.rx_bytes) }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.tx_bytes != null"
          :label="$t('page.maintenance.network.txBytes')"
        >
          {{ formatBytes(detail.tx_bytes) }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.rx_packets != null"
          :label="$t('page.maintenance.network.rxPackets')"
        >
          {{ detail.rx_packets?.toLocaleString() }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.tx_packets != null"
          :label="$t('page.maintenance.network.txPackets')"
        >
          {{ detail.tx_packets?.toLocaleString() }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.rx_errors != null"
          :label="$t('page.maintenance.network.rxErrors')"
        >
          {{ detail.rx_errors?.toLocaleString() }}
        </Descriptions.Item>
        <Descriptions.Item
          v-if="detail.tx_errors != null"
          :label="$t('page.maintenance.network.txErrors')"
        >
          {{ detail.tx_errors?.toLocaleString() }}
        </Descriptions.Item>
      </Descriptions>
    </Spin>
  </Drawer>
</template>

<style scoped>
.mobile-drawer :deep(.ant-drawer-content-wrapper) {
  border-radius: 12px 12px 0 0;
}
</style>
