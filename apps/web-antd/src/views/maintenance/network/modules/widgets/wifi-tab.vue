<script lang="ts" setup>
import type {
  NetworkCapabilities,
  NetworkInterfaceSummary,
  WifiAccessPoint,
  WifiConnectPreflight,
  WifiConnectRequest,
  WifiScanResult,
  WifiScanStatus,
  WifiStaStatus,
} from '@vben/types';

import { computed, onMounted, ref } from 'vue';

import { useRequestHandler } from '@vben/hooks';
import { IconifyIcon } from '@vben/icons';
import { $t } from '@vben/locales';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  List,
  message,
  Modal,
  Skeleton,
  Tag,
} from 'ant-design-vue';

import {
  connectWifi,
  disconnectWifi,
  fetchNetworkInterfaces,
  fetchWifiStatus,
  scanWifi,
  wifiConnectPreflight,
} from '#/api/core';

import {
  prefixToSubnetMask,
  securityShortLabel,
  signalQualityLevel,
} from '../schemas';
import WifiConnectModal from './wifi-connect-modal.vue';
import WifiIpConfig from './wifi-ip-config.vue';
import WifiSavedNetworks from './wifi-saved-networks.vue';

const props = defineProps<{
  capabilities: NetworkCapabilities | null;
  isMobile: boolean;
  readOnly: boolean;
}>();

const { handleRequest } = useRequestHandler();

const scanning = ref(false);
const initialLoading = ref(true);
const accessPoints = ref<WifiAccessPoint[]>([]);
const scanErrorMessage = ref('');
const scanStatus = ref<WifiScanStatus>('ready');
const wifiStatus = ref<null | WifiStaStatus>(null);
const bestWifiIface = ref<NetworkInterfaceSummary | null>(null);

const connectModalOpen = ref(false);
const selectedAp = ref<null | WifiAccessPoint>(null);
const connecting = ref(false);
const disconnecting = ref(false);

const connectResult = ref<'failed' | 'idle' | 'success'>('idle');
let connectResultTimer: ReturnType<typeof setTimeout> | undefined;

// Pull-to-refresh state
const pullContainer = ref<HTMLElement | null>(null);
const pullDistance = ref(0);
const isPulling = ref(false);
const pullThreshold = 60;

const descColumn = computed(() => (props.isMobile ? 1 : { xs: 1, sm: 2 }));
const canEditWifiIp = computed(
  () =>
    !props.readOnly &&
    props.capabilities?.can_configure_interfaces === true &&
    bestWifiIface.value !== null &&
    bestWifiIface.value !== undefined,
);
const showScanHint = computed(
  () =>
    !initialLoading.value &&
    !scanning.value &&
    accessPoints.value.length === 0 &&
    scanStatus.value !== 'ready' &&
    Boolean(scanHintMessage.value),
);
const scanHintMessage = computed(() => {
  switch (props.capabilities?.os) {
    case 'macos': {
      return $t('page.maintenance.network.wifiConfig.scanPermissionHintMacos');
    }
    case 'windows': {
      return $t(
        'page.maintenance.network.wifiConfig.scanPermissionHintWindows',
      );
    }
    default: {
      return '';
    }
  }
});

function formatRequestError(error: any): string {
  return (
    error?.response?.data?.message ||
    error?.response?.data?.msg ||
    error?.message ||
    String(error)
  );
}

async function loadWifiInterface() {
  await handleRequest(
    () => fetchNetworkInterfaces(),
    (data) => {
      const wifiIfaces = data.filter(
        (i: NetworkInterfaceSummary) => i.kind === 'wifi',
      );
      bestWifiIface.value =
        wifiIfaces.find(
          (i: NetworkInterfaceSummary) => i.link_state === 'up',
        ) ??
        wifiIfaces[0] ??
        null;
    },
  );
}

async function doScan() {
  scanning.value = true;
  scanErrorMessage.value = '';
  scanStatus.value = 'ready';
  await handleRequest(
    () => scanWifi(),
    (data: WifiScanResult) => {
      accessPoints.value = data.access_points;
      scanStatus.value = data.status;
      scanErrorMessage.value =
        data.status === 'ready' ? '' : (data.message ?? '');
    },
    (error) => {
      accessPoints.value = [];
      scanStatus.value = 'failed';
      scanErrorMessage.value = formatRequestError(error);
    },
  );
  scanning.value = false;
}

async function loadStatus() {
  await handleRequest(
    () => fetchWifiStatus(),
    (data) => {
      wifiStatus.value = data;
    },
  );
}

function openConnect(ap: WifiAccessPoint) {
  selectedAp.value = ap;
  connectModalOpen.value = true;
  connectResult.value = 'idle';
}

function openConnectHidden() {
  selectedAp.value = null;
  connectModalOpen.value = true;
  connectResult.value = 'idle';
}

const pendingPreflight = ref<null | WifiConnectPreflight>(null);
const pendingRequest = ref<null | WifiConnectRequest>(null);
const preflightConfirmOpen = ref(false);
const disconnectConfirmOpen = ref(false);

async function doConnect(request: WifiConnectRequest) {
  connecting.value = true;
  connectResult.value = 'idle';
  clearTimeout(connectResultTimer);

  // Run preflight check to detect AP side-effects.
  let preflight: null | WifiConnectPreflight = null;
  await handleRequest(
    () => wifiConnectPreflight(request),
    (data) => {
      preflight = data;
    },
  );

  if (preflight && (preflight as WifiConnectPreflight).ap_will_stop) {
    pendingPreflight.value = preflight;
    pendingRequest.value = request;
    connecting.value = false;

    if (props.isMobile) {
      preflightConfirmOpen.value = true;
    } else {
      const pf = preflight as WifiConnectPreflight;
      Modal.confirm({
        title: $t('page.maintenance.network.wifiConfig.connectConfirmTitle'),
        content: pf.warnings.join('\n\n'),
        okText: $t('page.maintenance.network.confirmAction'),
        cancelText: $t('page.maintenance.network.confirmCancel'),
        okType: 'danger',
        onOk: () => executeConnect(request),
        onCancel: () => {
          pendingPreflight.value = null;
          pendingRequest.value = null;
        },
      });
    }
    return;
  }

  await executeConnect(request);
}

async function executeConnect(request: WifiConnectRequest) {
  preflightConfirmOpen.value = false;
  const willLoseConnection =
    pendingPreflight.value?.connection_will_be_lost === true;
  connecting.value = true;
  connectResult.value = 'idle';
  clearTimeout(connectResultTimer);

  if (willLoseConnection) {
    message.info($t('page.maintenance.network.wifiConfig.connectSubmitted'));
    connectModalOpen.value = false;
  }

  await handleRequest(
    () => connectWifi(request),
    (data) => {
      wifiStatus.value = data;
      connectResult.value = 'success';
      if (!willLoseConnection) {
        message.success(
          $t('page.maintenance.network.wifiConfig.connectSuccess'),
        );
        connectResultTimer = setTimeout(() => {
          connectModalOpen.value = false;
          connectResult.value = 'idle';
        }, 1500);
      }
    },
    () => {
      if (!willLoseConnection) {
        connectResult.value = 'failed';
        message.error($t('page.maintenance.network.wifiConfig.connectFailed'));
        connectResultTimer = setTimeout(() => {
          connectResult.value = 'idle';
        }, 3000);
      }
    },
  );
  connecting.value = false;
  pendingPreflight.value = null;
  pendingRequest.value = null;
  if (!willLoseConnection) {
    await doScan();
  }
}

function requestDisconnect() {
  if (props.isMobile) {
    disconnectConfirmOpen.value = true;
  } else {
    Modal.confirm({
      title: $t('page.maintenance.network.wifiConfig.disconnect'),
      content: $t('page.maintenance.network.confirmDisconnectWifi'),
      okText: $t('page.maintenance.network.confirmAction'),
      cancelText: $t('page.maintenance.network.confirmCancel'),
      onOk: () => doDisconnect(),
    });
  }
}

const savedNetworksRef = ref<InstanceType<typeof WifiSavedNetworks> | null>(
  null,
);

async function doDisconnect() {
  disconnectConfirmOpen.value = false;
  disconnecting.value = true;
  await handleRequest(
    () => disconnectWifi({ disable_autoconnect: true }),
    () => {
      wifiStatus.value = null;
      message.success(
        $t('page.maintenance.network.wifiConfig.disconnectSuccess'),
      );
    },
  );
  disconnecting.value = false;
  await doScan();
  savedNetworksRef.value?.refresh();
}

function onSavedNetworkForgotten() {
  loadStatus();
  doScan();
}

function signalIcon(quality: number): string {
  const level = signalQualityLevel(quality);
  switch (level) {
    case 'excellent': {
      return 'mdi:wifi-strength-4';
    }
    case 'fair': {
      return 'mdi:wifi-strength-2';
    }
    case 'good': {
      return 'mdi:wifi-strength-3';
    }
    case 'weak': {
      return 'mdi:wifi-strength-1';
    }
    default: {
      return 'mdi:wifi-strength-outline';
    }
  }
}

// Pull-to-refresh handlers (mobile only)
let startY = 0;
function onTouchStart(e: TouchEvent) {
  if (!props.isMobile || scanning.value) return;
  const el = pullContainer.value;
  if (el && el.scrollTop === 0) {
    startY = e.touches[0]!.clientY;
    isPulling.value = true;
  }
}

function onTouchMove(e: TouchEvent) {
  if (!isPulling.value) return;
  const delta = e.touches[0]!.clientY - startY;
  if (delta > 0) {
    pullDistance.value = Math.min(delta * 0.4, pullThreshold * 1.5);
    if (delta > 10) e.preventDefault();
  }
}

async function onTouchEnd() {
  if (!isPulling.value) return;
  isPulling.value = false;
  if (pullDistance.value >= pullThreshold) {
    await doScan();
  }
  pullDistance.value = 0;
}

onMounted(async () => {
  await Promise.all([loadWifiInterface(), doScan(), loadStatus()]);
  initialLoading.value = false;
});
</script>

<template>
  <div>
    <!-- Wi-Fi interface status preview -->
    <Card v-if="bestWifiIface" size="small" class="mb-4">
      <div class="mb-3 flex items-center gap-3">
        <div
          class="flex items-center justify-center rounded-lg bg-primary/10"
          :class="isMobile ? 'h-9 w-9' : 'h-10 w-10'"
        >
          <IconifyIcon icon="mdi:wifi" class="size-5 text-primary" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="truncate text-sm font-semibold">{{
              bestWifiIface.display_name || bestWifiIface.name
            }}</span>
            <Tag
              :color="bestWifiIface.link_state === 'up' ? 'success' : 'default'"
              size="small"
              class="!m-0"
            >
              {{
                bestWifiIface.link_state === 'up'
                  ? $t('page.maintenance.network.linkUp')
                  : $t('page.maintenance.network.linkDown')
              }}
            </Tag>
            <Tag
              v-if="bestWifiIface.connected_ssid"
              color="blue"
              size="small"
              class="!m-0"
            >
              {{ bestWifiIface.connected_ssid }}
            </Tag>
          </div>
          <div
            v-if="bestWifiIface.mac_address"
            class="truncate text-xs text-gray-400"
          >
            {{ bestWifiIface.mac_address }}
          </div>
        </div>
        <div class="shrink-0">
          <Button
            v-if="wifiStatus?.connected && !props.readOnly"
            danger
            size="small"
            :loading="disconnecting"
            @click="requestDisconnect"
          >
            {{ $t('page.maintenance.network.wifiConfig.disconnect') }}
          </Button>
        </div>
      </div>

      <!-- Connected state: show detailed info -->
      <Descriptions
        v-if="wifiStatus?.connected"
        size="small"
        :column="descColumn"
        bordered
      >
        <Descriptions.Item label="SSID">
          <Tag color="blue" size="small" class="!m-0">
            {{ wifiStatus.ssid }}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item
          :label="$t('page.maintenance.network.wifiConfig.signal')"
        >
          {{ wifiStatus.signal_quality }}%
          <span
            v-if="wifiStatus.signal_dbm != null"
            class="ml-1 text-xs text-gray-400"
          >
            ({{ wifiStatus.signal_dbm }} dBm)
          </span>
        </Descriptions.Item>
        <Descriptions.Item
          :label="$t('page.maintenance.network.wifiConfig.ip')"
        >
          <span class="break-all">{{ wifiStatus.ip_address ?? '—' }}</span>
        </Descriptions.Item>
        <Descriptions.Item :label="$t('page.maintenance.network.subnetMask')">
          {{
            prefixToSubnetMask(
              bestWifiIface?.ipv4?.addresses?.[0]?.prefix_length,
            )
          }}
        </Descriptions.Item>
        <Descriptions.Item
          :label="$t('page.maintenance.network.wifiConfig.gateway')"
        >
          {{ wifiStatus.gateway ?? '—' }}
        </Descriptions.Item>
        <Descriptions.Item
          :label="$t('page.maintenance.network.wiredConfig.ipMode')"
        >
          <Tag size="small" class="!m-0">
            {{
              bestWifiIface?.ipv4?.method === 'static'
                ? $t('page.maintenance.network.static')
                : $t('page.maintenance.network.dhcp')
            }}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item
          :label="$t('page.maintenance.network.wifiConfig.security')"
        >
          {{ wifiStatus.security ?? '—' }}
        </Descriptions.Item>
        <Descriptions.Item
          :label="$t('page.maintenance.network.wifiConfig.band')"
        >
          {{ wifiStatus.band ?? '—' }}
          <span v-if="wifiStatus.channel" class="ml-1 text-xs text-gray-400">
            Ch {{ wifiStatus.channel }}
          </span>
        </Descriptions.Item>
        <Descriptions.Item
          v-if="wifiStatus.dns?.length"
          :label="$t('page.maintenance.network.wifiConfig.dns')"
          :span="isMobile ? 1 : 2"
        >
          <span class="break-all">{{ wifiStatus.dns.join(', ') }}</span>
        </Descriptions.Item>
      </Descriptions>

      <!-- Not connected: show basic interface info -->
      <Descriptions v-else size="small" :column="descColumn" bordered>
        <Descriptions.Item :label="$t('page.maintenance.network.ipAddress')">
          <span class="break-all">{{
            bestWifiIface.ipv4?.addresses?.[0]?.address ?? '—'
          }}</span>
        </Descriptions.Item>
        <Descriptions.Item :label="$t('page.maintenance.network.subnetMask')">
          {{
            prefixToSubnetMask(
              bestWifiIface.ipv4?.addresses?.[0]?.prefix_length,
            )
          }}
        </Descriptions.Item>
        <Descriptions.Item :label="$t('page.maintenance.network.gateway')">
          {{ bestWifiIface.ipv4?.gateway ?? '—' }}
        </Descriptions.Item>
        <Descriptions.Item
          :label="$t('page.maintenance.network.wiredConfig.ipMode')"
        >
          <Tag size="small" class="!m-0">
            {{
              bestWifiIface.ipv4?.method === 'static'
                ? $t('page.maintenance.network.static')
                : $t('page.maintenance.network.dhcp')
            }}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item
          v-if="bestWifiIface.ipv4?.dns?.length"
          :label="$t('page.maintenance.network.dnsServers')"
          :span="isMobile ? 1 : 2"
        >
          <span class="break-all">{{ bestWifiIface.ipv4.dns.join(', ') }}</span>
        </Descriptions.Item>
      </Descriptions>
    </Card>

    <!-- WiFi IP Configuration -->
    <WifiIpConfig
      v-if="canEditWifiIp && bestWifiIface"
      :interface-name="bestWifiIface.name"
      :current-ipv4="bestWifiIface.ipv4"
      :is-mobile="isMobile"
      @applied="
        () => {
          loadWifiInterface();
          loadStatus();
        }
      "
    />

    <!-- Scan section -->
    <Divider orientation="left" class="!my-3 !text-xs">
      {{ $t('page.maintenance.network.wifiConfig.scanTitle') }}
    </Divider>

    <div class="mb-3 flex items-center justify-end gap-2">
      <Button v-if="!readOnly" size="small" @click="openConnectHidden">
        {{
          isMobile
            ? $t('page.maintenance.network.wifiConfig.hiddenNetwork')
            : $t('page.maintenance.network.wifiConfig.connectToHidden')
        }}
      </Button>
      <Button
        type="primary"
        ghost
        size="small"
        :loading="scanning"
        @click="doScan"
      >
        {{
          scanning
            ? $t('page.maintenance.network.wifiConfig.scanning')
            : $t('page.maintenance.network.wifiConfig.scan')
        }}
      </Button>
    </div>

    <!-- Pull-to-refresh indicator (mobile) -->
    <div
      v-if="isMobile && pullDistance > 0"
      class="flex items-center justify-center py-2 text-xs text-gray-400 transition-opacity"
      :style="{ height: `${pullDistance}px` }"
    >
      <IconifyIcon
        icon="mdi:arrow-down"
        class="mr-1 size-4 transition-transform"
        :class="{ 'rotate-180': pullDistance >= pullThreshold }"
      />
      {{
        pullDistance >= pullThreshold
          ? $t('page.maintenance.network.wifiConfig.releaseToRefresh')
          : $t('page.maintenance.network.wifiConfig.pullToRefresh')
      }}
    </div>

    <!-- Wi-Fi list with pull-to-refresh container -->
    <div
      ref="pullContainer"
      @touchstart.passive="onTouchStart"
      @touchmove="onTouchMove"
      @touchend="onTouchEnd"
    >
      <!-- Skeleton screen during initial load -->
      <div v-if="initialLoading" class="flex flex-col gap-2">
        <div
          v-for="i in 5"
          :key="i"
          class="flex items-center gap-3 rounded-md px-3 py-3"
        >
          <Skeleton.Avatar :size="20" shape="square" active />
          <div class="flex-1">
            <Skeleton.Input active style="width: 60%; height: 16px" />
            <Skeleton.Input
              active
              style="width: 40%; height: 12px; margin-top: 4px"
            />
          </div>
        </div>
      </div>

      <template v-else>
        <Alert
          v-if="showScanHint"
          type="info"
          show-icon
          class="!mb-3"
          :message="scanHintMessage"
        />

        <Empty
          v-if="accessPoints.length === 0 && !scanning"
          :description="$t('page.maintenance.network.wifiConfig.noNetworks')"
        />

        <List v-else size="small" :data-source="accessPoints">
          <template #renderItem="{ item }">
            <List.Item
              class="wifi-list-item !px-3"
              :class="{ 'wifi-list-item--mobile': isMobile }"
            >
              <div class="flex w-full items-center gap-3">
                <IconifyIcon
                  :icon="signalIcon(item.signal_quality)"
                  :class="
                    item.is_connected ? 'text-green-500' : 'text-gray-400'
                  "
                  class="size-5 shrink-0"
                />

                <div
                  class="min-w-0 flex-1"
                  @click="
                    isMobile && !readOnly && !item.is_connected
                      ? openConnect(item)
                      : undefined
                  "
                >
                  <div class="flex items-center gap-2">
                    <span class="truncate text-sm font-medium">{{
                      item.ssid
                    }}</span>
                    <Tag
                      v-if="item.is_connected"
                      color="success"
                      size="small"
                      class="!m-0"
                    >
                      {{ $t('page.maintenance.network.wifiConfig.connected') }}
                    </Tag>
                  </div>
                  <div class="text-xs text-gray-400">
                    <span v-if="securityShortLabel(item.security)">
                      {{ securityShortLabel(item.security) }}
                    </span>
                    <span class="mx-1">·</span>
                    {{ item.band }}
                    <span class="mx-1">·</span>
                    Ch {{ item.channel }}
                    <span class="mx-1">·</span>
                    {{ item.signal_quality }}%
                  </div>
                </div>

                <Button
                  v-if="!readOnly && !item.is_connected"
                  size="small"
                  @click="openConnect(item)"
                >
                  {{ $t('page.maintenance.network.wifiConfig.connect') }}
                </Button>
              </div>
            </List.Item>
          </template>
        </List>
      </template>
    </div>

    <!-- Saved Wi-Fi Networks -->
    <WifiSavedNetworks
      v-if="!readOnly"
      ref="savedNetworksRef"
      :is-mobile="isMobile"
      @forgotten="onSavedNetworkForgotten"
    />

    <!-- Desktop: Modal / Mobile: Bottom-sheet Drawer -->
    <template v-if="isMobile">
      <Drawer
        :open="connectModalOpen"
        :title="
          selectedAp
            ? `${$t('page.maintenance.network.wifiConfig.connect')} — ${selectedAp.ssid}`
            : $t('page.maintenance.network.wifiConfig.connectToHidden')
        "
        placement="bottom"
        height="auto"
        class="wifi-connect-sheet"
        :closable="true"
        :destroy-on-close="true"
        @close="connectModalOpen = false"
      >
        <WifiConnectModal
          :open="true"
          :ap="selectedAp"
          :connecting="connecting"
          :connect-result="connectResult"
          :is-mobile="true"
          :inline-mode="true"
          @cancel="connectModalOpen = false"
          @connect="doConnect"
        />
      </Drawer>
    </template>
    <template v-else>
      <WifiConnectModal
        :open="connectModalOpen"
        :ap="selectedAp"
        :connecting="connecting"
        :connect-result="connectResult"
        :is-mobile="false"
        @cancel="connectModalOpen = false"
        @connect="doConnect"
      />
    </template>

    <!-- Mobile: Preflight confirmation drawer -->
    <Drawer
      v-if="isMobile"
      :open="preflightConfirmOpen"
      placement="bottom"
      height="auto"
      :closable="true"
      :title="$t('page.maintenance.network.wifiConfig.connectConfirmTitle')"
      class="wifi-confirm-sheet"
      @close="
        preflightConfirmOpen = false;
        pendingPreflight = null;
        pendingRequest = null;
      "
    >
      <Alert v-if="pendingPreflight" type="warning" show-icon class="!mb-4">
        <template #message>
          <div
            v-for="(w, idx) in pendingPreflight.warnings"
            :key="idx"
            class="text-sm"
          >
            {{ w }}
          </div>
        </template>
      </Alert>
      <div class="flex gap-3">
        <Button
          block
          @click="
            preflightConfirmOpen = false;
            pendingPreflight = null;
            pendingRequest = null;
          "
        >
          {{ $t('page.maintenance.network.confirmCancel') }}
        </Button>
        <Button
          type="primary"
          danger
          block
          :loading="connecting"
          @click="pendingRequest && executeConnect(pendingRequest)"
        >
          {{ $t('page.maintenance.network.confirmAction') }}
        </Button>
      </div>
    </Drawer>

    <!-- Mobile: Disconnect confirmation drawer -->
    <Drawer
      v-if="isMobile"
      :open="disconnectConfirmOpen"
      placement="bottom"
      height="auto"
      :closable="true"
      :title="$t('page.maintenance.network.wifiConfig.disconnect')"
      class="wifi-confirm-sheet"
      @close="disconnectConfirmOpen = false"
    >
      <p class="mb-4 text-sm text-gray-600">
        {{ $t('page.maintenance.network.confirmDisconnectWifi') }}
      </p>
      <div class="flex gap-3">
        <Button block @click="disconnectConfirmOpen = false">
          {{ $t('page.maintenance.network.confirmCancel') }}
        </Button>
        <Button
          type="primary"
          danger
          block
          :loading="disconnecting"
          @click="() => doDisconnect()"
        >
          {{ $t('page.maintenance.network.confirmAction') }}
        </Button>
      </div>
    </Drawer>
  </div>
</template>

<style scoped>
.wifi-list-item--mobile {
  cursor: pointer;
  transition: background-color 0.15s;
}

.wifi-list-item--mobile:active {
  background-color: rgb(0 0 0 / 4%);
}

.wifi-connect-sheet :deep(.ant-drawer-content-wrapper),
.wifi-confirm-sheet :deep(.ant-drawer-content-wrapper) {
  max-height: 80vh;
  border-radius: 12px 12px 0 0;
}

.wifi-connect-sheet :deep(.ant-drawer-body),
.wifi-confirm-sheet :deep(.ant-drawer-body) {
  padding-bottom: max(16px, env(safe-area-inset-bottom));
}
</style>
