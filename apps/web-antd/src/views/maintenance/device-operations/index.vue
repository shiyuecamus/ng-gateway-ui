<script lang="ts" setup>
import type { IdType } from '@vben/types';

import type { ControlIntent, StoredControlIntent } from './modules/intent';
import type { IntentRequest, Operand } from './modules/schemas';

import type { ActionInfo } from '#/api/core/action-configuration';
import type { ChannelDetailView } from '#/api/generated/channel-detail-view';
import type { DeviceDetailView } from '#/api/generated/device-list-view';
import type { PointDetailView } from '#/api/generated/point-page-view';

import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { useRoute } from 'vue-router';

import { JsonViewer, Page } from '@vben/common-ui';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';
import { useUserStore } from '@vben/stores';

import { Alert, Button, Card, Input, Modal, Select } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { fetchActionPage, getActionById } from '#/api/core/action';
import { actionForm } from '#/api/core/action-configuration';
import { fetchChannelList, getSubDevicesById } from '#/api/core/channel';
import {
  findControlOperation,
  getControlCapabilities,
  getControlServiceStatus,
  submitControl,
} from '#/api/core/control';
import { fetchPointPage, getPointById } from '#/api/core/point';
import { stringifyExact } from '#/shared/scalar';

import ControlAuthorityView from './modules/authority.vue';
import ControlHistoryView from './modules/history.vue';
import {
  listControlIntents,
  loadControlIntent,
  prepareControlIntent,
  resetControlIntent,
} from './modules/intent';
import ControlOperationView from './modules/operation.vue';
import {
  actionOperands,
  initialValues,
  operandsInput,
  operationSchema,
  pointOperand,
} from './modules/schemas';

defineOptions({ name: 'DeviceOperations' });
const TargetAccess = defineAsyncComponent(() => import('./modules/access.vue'));
const route = useRoute();
const userStore = useUserStore();
const principal = computed(() =>
  userStore.userInfo ? `user:${userStore.userInfo.id}` : '',
);
const { handleRequest } = useRequestHandler();
const key = 'page.deviceOperations';
const operationId = ref('');
const lookupId = ref('');
const lookupKey = ref('');
const lookupMessage = ref('');
const storedIntents = shallowRef<StoredControlIntent[]>([]);
const submitting = ref(false);
const canAction = ref(false);
const canPoint = ref(false);
const canEngineer = ref(false);
const canReadAll = ref(false);
const canReconcile = ref(false);
const controlFault = ref('');
const channelOptions = shallowRef<ChannelDetailView[]>([]);
const deviceOptions = shallowRef<DeviceDetailView[]>([]);
const actionOptions = shallowRef<ActionInfo[]>([]);
const pointOptions = shallowRef<PointDetailView[]>([]);
const selectedChannelId = ref<IdType>();
const selectedDeviceId = ref<IdType>();
const selectedId = ref<number>();
const kind = ref<'action' | 'point_write'>('action');
const search = ref('');
const page = ref(1);
const pages = ref(1);
const loading = ref(false);
const ready = ref(false);
const errorText = ref('');
const review = shallowRef<{
  intent?: ControlIntent<IntentRequest>;
  owner: string;
  request: IntentRequest;
  target: string;
}>();
let disposed = false;
let mounted = false;
let accessGeneration = 0;
let revision = 0;
let pendingSelection:
  | undefined
  | { channel?: number; device?: number; target?: number };
const isPoint = computed(() => kind.value === 'point_write');
const canExecute = computed(() =>
  isPoint.value ? canPoint.value : canAction.value,
);
const channel = computed(() =>
  channelOptions.value.find((row) => row.id === selectedChannelId.value),
);
const device = computed(() =>
  deviceOptions.value.find((row) => row.id === selectedDeviceId.value),
);
const action = computed(() =>
  isPoint.value
    ? undefined
    : actionOptions.value.find((row) => row.id === selectedId.value),
);
const point = computed(() =>
  isPoint.value
    ? pointOptions.value.find((row) => row.id === selectedId.value)
    : undefined,
);
const method = computed(() =>
  action.value?.target.kind === 'opcua_method'
    ? action.value.target
    : undefined,
);
const targetKey = computed(() => `${kind.value}:${selectedId.value}`);
const targetName = computed(() => point.value?.name ?? action.value?.name);
const inputs = computed<Operand[]>(() => {
  if (point.value) return [pointOperand(point.value)];
  return action.value ? actionOperands(action.value) : [];
});
const selectedIntent = computed(() =>
  storedIntents.value.find((item) => item.target === targetKey.value),
);
const configurationActive = computed(() => {
  const configuration = channel.value?.configuration;
  return (
    configuration?.state === 'active' &&
    configuration.applied_revision === configuration.desired_revision
  );
});
const isFormDisabled = computed(
  () =>
    !ready.value ||
    !principal.value ||
    !canExecute.value ||
    !configurationActive.value ||
    !channel.value ||
    !device.value ||
    device.value.status !== 0 ||
    device.value.channel_id !== channel.value.id ||
    !(
      point.value?.device_id === device.value.id ||
      action.value?.deviceId === device.value.id
    ),
);
const choices = computed(() =>
  isPoint.value
    ? pointOptions.value.map((row) => ({
        label: `${row.name} · ${row.key}`,
        value: row.id,
      }))
    : actionOptions.value.map((row) => ({ label: row.name, value: row.id })),
);

function refreshStoredIntents() {
  storedIntents.value = listControlIntents(principal.value).filter((intent) =>
    /^(?:action|point_write):/.test(intent.target),
  );
}
function replaceIntent() {
  if (!selectedId.value || !principal.value || submitting.value) return;
  resetControlIntent(principal.value, targetKey.value);
  refreshStoredIntents();
}
function displayOperation(id: string, owner: string) {
  if (disposed || !owner || owner !== principal.value) return;
  operationId.value = id;
  sessionStorage.setItem(`ng-control-last-operation:${owner}`, id);
}
async function recoverIntent() {
  const owner = principal.value;
  const idempotency = lookupKey.value.trim();
  lookupMessage.value = '';
  if (!owner || !idempotency) return;
  await handleRequest(
    () => findControlOperation(idempotency),
    (details) => {
      if (owner !== principal.value || idempotency !== lookupKey.value.trim())
        return;
      if (details) displayOperation(details.operation.operation_id, owner);
      else lookupMessage.value = $t('page.control.operationNotRegistered');
    },
  );
}

function matches(request: IntentRequest): boolean {
  return (
    !disposed &&
    !isFormDisabled.value &&
    request.operation === kind.value &&
    request.expected_channel_id === channel.value?.id &&
    request.expected_device_id === device.value?.id &&
    request.expected_configuration_revision ===
      channel.value?.configuration?.applied_revision &&
    request.target_id === selectedId.value
  );
}

async function confirmExecution() {
  const pending = review.value;
  if (
    !pending ||
    submitting.value ||
    pending.owner !== principal.value ||
    pending.target !== targetKey.value ||
    !matches(pending.request)
  )
    return;
  review.value = undefined;
  submitting.value = true;
  const { owner, target } = pending;
  try {
    await handleRequest(
      async () => {
        const saved = loadControlIntent<IntentRequest>(owner, target);
        if (saved?.idempotencyKey !== pending.intent?.idempotencyKey) {
          refreshStoredIntents();
          throw new Error($t(`${key}.originalChanged`));
        }
        const intent =
          pending.intent ??
          prepareControlIntent(owner, target, pending.request);
        refreshStoredIntents();
        lookupKey.value = intent.idempotencyKey;
        const prior = await findControlOperation(intent.idempotencyKey);
        if (disposed || principal.value !== owner) return null;
        if (prior) return prior.operation;
        if (!matches(intent.request)) return null;
        return submitControl({
          ...intent.request,
          idempotency_key: intent.idempotencyKey,
        });
      },
      (operation) => {
        if (operation) displayOperation(operation.operation_id, owner);
      },
    );
  } finally {
    if (owner === principal.value) submitting.value = false;
  }
}

async function retryOriginalIntent() {
  if (!selectedIntent.value || !principal.value || submitting.value) return;
  const intent = loadControlIntent<IntentRequest>(
    principal.value,
    targetKey.value,
  );
  if (!intent) return;
  const owner = principal.value;
  const target = targetKey.value;
  lookupKey.value = intent.idempotencyKey;
  await handleRequest(
    () => findControlOperation(intent.idempotencyKey),
    (prior) => {
      if (disposed || owner !== principal.value || target !== targetKey.value)
        return;
      if (prior) {
        displayOperation(prior.operation.operation_id, owner);
        return;
      }
      if (!matches(intent.request)) {
        errorText.value = $t(`${key}.originalChanged`);
        return;
      }
      review.value = { owner, target, intent, request: intent.request };
    },
  );
}

const [Form, formApi] = useVbenForm({
  commonConfig: { labelClass: 'text-[14px] w-1/3' },
  handleSubmit: (values: Record<string, unknown>) => {
    const expected = channel.value?.configuration?.applied_revision;
    const target = selectedId.value;
    if (
      !expected ||
      !target ||
      isFormDisabled.value ||
      selectedIntent.value ||
      submitting.value ||
      review.value
    )
      return;
    errorText.value = '';
    try {
      const request: IntentRequest = {
        operation: kind.value,
        target_id: target,
        expected_channel_id: Number(selectedChannelId.value),
        expected_device_id: Number(selectedDeviceId.value),
        expected_configuration_revision: expected,
        timeout_ms: Number(values.timeout_ms),
        input: operandsInput(inputs.value, values, isPoint.value),
      };
      review.value = {
        owner: principal.value,
        target: targetKey.value,
        request,
      };
    } catch (error) {
      errorText.value = error instanceof Error ? error.message : String(error);
    }
  },
  schema: [],
  submitButtonOptions: { content: $t('page.control.execute') },
  resetButtonOptions: { show: false },
  showDefaultActions: true,
});

watch(
  [isFormDisabled, selectedIntent, submitting],
  () =>
    formApi.setState({
      submitButtonOptions: {
        content: $t('page.control.execute'),
        disabled:
          isFormDisabled.value || !!selectedIntent.value || submitting.value,
        loading: submitting.value,
      },
    }),
  { immediate: true },
);
watch(
  [action, point, kind],
  async () => {
    const generation = ++revision;
    ready.value = false;
    review.value = undefined;
    errorText.value = '';
    formApi.setState({
      schema: targetName.value ? operationSchema(inputs.value) : [],
    });
    await nextTick();
    if (disposed || revision !== generation) return;
    await formApi.resetForm({
      values: targetName.value ? initialValues(inputs.value) : {},
    });
    if (generation === revision && !disposed) ready.value = !!targetName.value;
  },
  { flush: 'sync' },
);

watch(selectedChannelId, async (id, _old, cleanup) => {
  const controller = new AbortController();
  cleanup(() => controller.abort());
  selectedDeviceId.value = undefined;
  deviceOptions.value = [];
  selectedId.value = undefined;
  if (!id) return;
  const rows = await handleRequest(() =>
    getSubDevicesById(
      id,
      { sort_by: 'device_name', sort_order: 'asc' },
      controller.signal,
    ),
  );
  if (
    !rows ||
    controller.signal.aborted ||
    disposed ||
    id !== selectedChannelId.value
  )
    return;
  deviceOptions.value = rows;
  if (
    pendingSelection?.channel === id &&
    rows.some((row) => row.id === pendingSelection?.device)
  ) {
    selectedDeviceId.value = pendingSelection.device;
  }
});

watch(
  [selectedDeviceId, kind],
  () => {
    page.value = 1;
    search.value = '';
    selectedId.value = undefined;
  },
  { flush: 'sync' },
);
watch(
  [selectedDeviceId, kind, page, search],
  async ([id, mode, number, query], _old, cleanup) => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    cleanup(() => {
      controller.abort();
      clearTimeout(timer);
    });
    actionOptions.value = [];
    pointOptions.value = [];
    selectedId.value = undefined;
    loading.value = false;
    if (!id) {
      pages.value = 1;
      return;
    }
    const fetchPage = async () => {
      loading.value = true;
      const params = {
        device_id: id,
        name: query || undefined,
        page: String(number),
        page_size: '50',
        sort_by: 'name',
        sort_order: 'asc' as const,
      };
      try {
        if (mode === 'action') {
          const result = await handleRequest(() =>
            fetchActionPage(params, controller.signal),
          );
          if (!result || controller.signal.aborted) return;
          actionOptions.value = result.records.map((row) => actionForm(row));
          pages.value = result.pages;
        } else {
          const result = await handleRequest(() =>
            Promise.all(
              [1, 2].map((access_mode) =>
                fetchPointPage({ ...params, access_mode }, controller.signal),
              ),
            ),
          );
          if (!result || controller.signal.aborted) return;
          pointOptions.value = result.flatMap((row) => row.records);
          pages.value = Math.max(...result.map((row) => row.pages));
        }
        if (pendingSelection?.device === id) {
          const target = pendingSelection.target;
          pendingSelection = undefined;
          if (!target || target <= 0 || !Number.isSafeInteger(target)) return;
          if (!choices.value.some((row) => row.value === target)) {
            // Deep links can refer to a target outside the first result page.
            if (mode === 'action') {
              const exact = await handleRequest(() =>
                getActionById(target, controller.signal),
              );
              if (
                controller.signal.aborted ||
                exact?.deviceId !== id ||
                exact.id !== target
              )
                return;
              actionOptions.value = [exact, ...actionOptions.value];
            } else {
              const exact = await handleRequest(() =>
                getPointById(target, controller.signal),
              );
              if (
                controller.signal.aborted ||
                exact?.device_id !== id ||
                exact.id !== target ||
                exact.access_mode === 0
              )
                return;
              pointOptions.value = [exact, ...pointOptions.value];
            }
          }
          selectedId.value = target;
        }
      } finally {
        if (!controller.signal.aborted) loading.value = false;
      }
    };
    if (query) timer = setTimeout(() => void fetchPage(), 240);
    else await fetchPage();
  },
);

async function refreshAccess() {
  const generation = ++accessGeneration;
  const owner = principal.value;
  if (!owner) return;
  canAction.value = false;
  canPoint.value = false;
  canEngineer.value = false;
  canReadAll.value = false;
  canReconcile.value = false;
  const [policy, service, channels] = await Promise.all([
    handleRequest(getControlCapabilities),
    handleRequest(getControlServiceStatus),
    handleRequest(() =>
      fetchChannelList({ sort_by: 'name', sort_order: 'asc' }),
    ),
  ]);
  if (generation !== accessGeneration || disposed || owner !== principal.value)
    return;
  canAction.value = !!(policy?.canExecuteAction && service?.available);
  canPoint.value = !!(policy?.canWritePoint && service?.available);
  canEngineer.value = !!policy?.canEngineer;
  canReadAll.value = !!policy?.canReadAll;
  canReconcile.value = !!policy?.canReconcile;
  controlFault.value = service?.available
    ? ''
    : (service?.fault ?? $t('page.control.serviceUnavailable'));
  const previous = channel.value?.configuration?.desired_revision;
  channelOptions.value = channels ?? [];
  if (previous && previous !== channel.value?.configuration?.desired_revision) {
    selectedDeviceId.value = undefined;
    selectedId.value = undefined;
    errorText.value = $t(`${key}.originalChanged`);
  }
  if (
    pendingSelection?.channel &&
    channels?.some((row) => row.id === pendingSelection?.channel)
  )
    selectedChannelId.value = pendingSelection.channel;
}

function resetAccess() {
  accessGeneration++;
  revision++;
  review.value = undefined;
  canAction.value = false;
  canPoint.value = false;
  canEngineer.value = false;
  canReadAll.value = false;
  canReconcile.value = false;
  selectedChannelId.value = undefined;
  selectedDeviceId.value = undefined;
  selectedId.value = undefined;
  channelOptions.value = [];
  deviceOptions.value = [];
  pointOptions.value = [];
  actionOptions.value = [];
  lookupKey.value = '';
  lookupId.value = '';
  lookupMessage.value = '';
  errorText.value = '';
  controlFault.value = '';
  submitting.value = false;
  operationId.value = principal.value
    ? (sessionStorage.getItem(`ng-control-last-operation:${principal.value}`) ??
      '')
    : '';
  refreshStoredIntents();
}
watch(
  principal,
  () => {
    pendingSelection = undefined;
    resetAccess();
    if (mounted) void refreshAccess();
  },
  { flush: 'sync' },
);
onMounted(async () => {
  mounted = true;
  resetAccess();
  pendingSelection = {
    channel: Number(route.query.channel_id),
    device: Number(route.query.device_id),
    target: Number(route.query.target_id),
  };
  if (route.query.operation === 'point_write') kind.value = 'point_write';
  if (typeof route.query.operation_id === 'string')
    operationId.value = route.query.operation_id;
  await refreshAccess();
});
onBeforeUnmount(() => {
  disposed = true;
  accessGeneration++;
  revision++;
});
</script>
<template>
  <Page auto-content-height class="h-full">
    <div class="flex h-full flex-col gap-4">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">
            {{ $t('page.maintenance.deviceOperations.title') }}
          </h1>
          <p class="mt-1 text-sm text-muted-foreground">
            {{ $t(`${key}.intro`) }}
          </p>
        </div>
        <span
          v-if="channel"
          class="rounded-md border bg-card px-3 py-2 text-xs"
        >
          {{ $t('page.control.configuration') }} ·
          {{ channel.configuration?.applied_revision ?? '—' }}
        </span>
      </header>
      <Card :body-style="{ padding: '16px' }">
        <div class="flex w-full flex-wrap items-center gap-3">
          <Select
            v-model:value="selectedChannelId"
            :allow-clear="true"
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
            :options="
              deviceOptions.map((d) => ({
                label: d.device_name,
                value: d.id,
              }))
            "
            class="w-full min-w-0 sm:w-64"
            :aria-label="$t('page.monitor.realtime.device')"
            :placeholder="$t('page.monitor.realtime.device')"
          />
          <div
            class="inline-flex rounded-md border p-1"
            role="group"
            :aria-label="$t(`${key}.kind`)"
          >
            <Button
              :type="isPoint ? 'text' : 'primary'"
              :aria-pressed="!isPoint"
              @click="kind = 'action'"
            >
              {{ $t(`${key}.actions`) }}
            </Button>
            <Button
              :type="isPoint ? 'primary' : 'text'"
              :aria-pressed="isPoint"
              @click="kind = 'point_write'"
            >
              {{ $t(`${key}.write`) }}
            </Button>
          </div>
          <Select
            v-model:value="selectedId"
            data-testid="operation-target"
            allow-clear
            show-search
            :filter-option="false"
            :options="choices"
            :loading="loading"
            class="w-full min-w-0 sm:w-64"
            :aria-label="
              isPoint ? $t(`${key}.point`) : $t('page.southward.action.title')
            "
            :placeholder="
              isPoint ? $t(`${key}.point`) : $t('page.southward.action.title')
            "
            :disabled="!selectedDeviceId || submitting"
            @search="
              (text: string) => {
                if (text || !selectedId) {
                  search = text;
                  page = 1;
                }
              }
            "
          />
          <template v-if="pages > 1">
            <Button :disabled="page <= 1 || loading" @click="page--">
              {{ $t(`${key}.previous`) }}
            </Button>
            <span>{{ page }} / {{ pages }}</span>
            <Button :disabled="page >= pages || loading" @click="page++">
              {{ $t(`${key}.next`) }}
            </Button>
          </template>
          <Button @click="refreshAccess">
            {{ $t('page.control.refresh') }}
          </Button>
        </div>
      </Card>

      <Alert
        v-if="controlFault"
        type="error"
        show-icon
        :message="controlFault"
      />
      <TargetAccess
        v-if="
          canEngineer &&
          targetName &&
          selectedId &&
          device &&
          channel?.configuration &&
          device.channel_id === channel.id
        "
        :key="
          [
            principal,
            channel.id,
            channel.configuration.desired_revision,
            device.id,
            targetKey,
          ].join('/')
        "
        :revision="channel.configuration.desired_revision"
        :address="{
          channel_id: channel.id,
          device_id: device.id,
          target_id: selectedId,
          operation: kind,
        }"
      />
      <ControlAuthorityView
        v-if="canEngineer && selectedChannelId && selectedDeviceId"
        :channel-id="selectedChannelId"
        :device-id="selectedDeviceId"
      />
      <div class="flex flex-1 flex-col">
        <div class="grid h-full grid-cols-1 gap-4 xl:grid-cols-2">
          <Card
            :title="
              isPoint
                ? $t(`${key}.value`)
                : $t('page.southward.action.parameter.title')
            "
            class="flex h-full flex-col"
            :body-style="{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              padding: '16px',
            }"
          >
            <div class="flex-1 overflow-auto">
              <Alert
                class="mb-3"
                type="info"
                show-icon
                :message="$t('page.control.executionHint')"
              />
              <Alert
                v-if="errorText"
                type="warning"
                class="mb-3"
                show-icon
                :message="errorText"
              />
              <div v-if="method" class="mb-3 rounded-md border p-3">
                <h3 class="font-medium">
                  {{ $t(`${key}.method`) }}
                </h3>
                <code class="block break-all text-xs">
                  {{ method.signature.object_id }} →
                  {{ method.signature.method_id }}
                </code>
                <p class="my-2">
                  {{ $t(`${key}.effect`) }} ·
                  {{
                    method.effect.kind === 'nodes'
                      ? method.effect.nodes.join(', ')
                      : $t(`${key}.authority`)
                  }}
                </p>
                <p v-if="method.signature.inputs.length === 0">
                  {{ $t(`${key}.zero`) }}
                </p>
                <p
                  v-for="(input, i) in method.signature.inputs"
                  :key="i"
                  class="break-all text-xs text-muted-foreground"
                >
                  {{ i + 1 }} · {{ input.name }} · {{ input.type_id }} ·
                  {{ $t(`${key}.rank`) }} {{ input.value_rank }}
                  {{ input.optional ? $t(`${key}.optional`) : '' }}
                </p>
                <div
                  v-if="method.signature.defaults.length > 0"
                  class="my-2 text-xs"
                >
                  <strong>{{ $t(`${key}.serverDefaults`) }}</strong>
                  <p
                    v-for="row in method.signature.defaults"
                    :key="row.name"
                    class="break-all"
                  >
                    {{ row.name }} ·
                    <code>{{ stringifyExact(row.value) }}</code>
                  </p>
                  <p>{{ $t(`${key}.noBlankFill`) }}</p>
                </div>
                <details
                  v-if="method.signature.types.length > 0"
                  class="my-2 text-xs"
                >
                  <summary class="cursor-pointer">
                    {{ $t(`${key}.dataDefinitions`) }}
                  </summary>
                  <div
                    v-for="type in method.signature.types"
                    :key="type.type_id"
                    class="my-2 rounded border p-2"
                  >
                    <strong>{{ type.name }}</strong>
                    <p class="break-all">{{ type.type_id }}</p>
                    <template v-if="type.definition.kind === 'structure'">
                      <code class="break-all">
                        Default Binary ·
                        {{ type.definition.encoding_id }}
                      </code>
                      <p
                        v-for="{ field, max_string_length } in type.definition
                          .fields"
                        :key="field.name"
                        class="break-all"
                      >
                        {{ field.name }} · {{ field.type_id }}
                        {{
                          field.value_rank > 0
                            ? `[${field.dimensions.join(',')}]`
                            : ''
                        }}
                        {{ field.optional ? $t(`${key}.optional`) : '' }}
                        {{ max_string_length ? `≤ ${max_string_length}` : '' }}
                      </p>
                    </template>
                    <p v-else-if="type.definition.kind === 'enumeration'">
                      {{
                        type.definition.literals
                          .map((value) => `${value.name} = ${value.value}`)
                          .join(' · ')
                      }}
                    </p>
                    <p v-else>{{ type.base_type_id }}</p>
                  </div>
                </details>
                <div
                  v-if="method.signature.outputs.length > 0"
                  class="my-2 text-xs"
                >
                  <strong>{{ $t(`${key}.resultSignature`) }}</strong>
                  <p
                    v-for="field in method.signature.outputs"
                    :key="field.name"
                    class="break-all"
                  >
                    {{ field.name }} · {{ field.type_id }}
                  </p>
                </div>
                <p class="mt-2 text-xs">{{ $t(`${key}.liveCheck`) }}</p>
              </div>
              <div v-if="point" class="mb-2 rounded border p-3">
                <strong>{{ point.key }}</strong> · {{ point.name }}
                {{ point.unit ?? '' }}
                <JsonViewer :value="point.driver_config" :sort="false" boxed />
              </div>
              <Form
                :disabled="isFormDisabled || !!selectedIntent || submitting"
              />
              <Alert
                v-if="selectedChannelId && !configurationActive"
                class="mt-3"
                type="warning"
                :message="$t('page.control.configurationNotActive')"
              />
              <div v-if="selectedIntent" class="mt-3 rounded border p-3">
                <h3>{{ $t('page.control.originalRequest') }}</h3>
                <code class="break-all text-xs">{{
                  selectedIntent.idempotencyKey
                }}</code>
                <JsonViewer
                  :value="selectedIntent.request"
                  :sort="false"
                  boxed
                />
                <Button
                  class="mt-2"
                  :disabled="!canExecute || submitting"
                  :loading="submitting"
                  @click="retryOriginalIntent"
                >
                  {{ $t('page.control.retryOriginalIntent') }}
                </Button>
              </div>
              <Button
                class="mt-4"
                :disabled="isFormDisabled || submitting || !selectedIntent"
                @click="replaceIntent"
              >
                {{ $t('page.control.newIntent') }}
              </Button>
              <p class="mt-2 text-sm text-muted-foreground">
                {{ $t('page.control.retryHint') }}
              </p>
            </div>
          </Card>
          <Card
            :title="$t('common.result')"
            class="flex h-full flex-col"
            :body-style="{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              padding: '16px',
            }"
          >
            <div class="flex-1 overflow-auto">
              <div class="mb-4 flex flex-col gap-2">
                <p class="text-sm">
                  {{ $t('page.control.recoverIntentHint') }}
                </p>
                <Select
                  v-model:value="lookupKey"
                  show-search
                  :options="
                    storedIntents.map((intent) => ({
                      label: `${intent.target} · ${intent.idempotencyKey}`,
                      value: intent.idempotencyKey,
                    }))
                  "
                  :placeholder="$t('page.control.savedIntents')"
                />
                <Input
                  v-model:value="lookupKey"
                  :placeholder="$t('page.control.idempotencyKey')"
                />
                <Button
                  :disabled="!lookupKey.trim() || !principal"
                  @click="recoverIntent"
                >
                  {{ $t('page.control.recoverIntent') }}
                </Button>
                <Alert
                  v-if="lookupMessage"
                  type="info"
                  :message="lookupMessage"
                />
              </div>
              <div class="mb-4 flex gap-2">
                <Input
                  v-model:value="lookupId"
                  :placeholder="$t('page.control.operationId')"
                />
                <Button
                  :disabled="!lookupId.trim()"
                  @click="operationId = lookupId.trim()"
                >
                  {{ $t('page.control.lookup') }}
                </Button>
              </div>
              <ControlOperationView
                v-if="operationId"
                :operation-id="operationId"
                :can-reconcile="canReconcile"
              />
              <p v-else class="text-muted-foreground">
                {{ $t('common.noData') }}
              </p>
            </div>
          </Card>
        </div>
      </div>
      <Card
        :title="$t('page.control.history.title')"
        :body-style="{ padding: '16px' }"
      >
        <ControlHistoryView
          :can-read-all="canReadAll"
          :principal="principal"
          :selected-channel-id="selectedChannelId"
          :selected-device-id="selectedDeviceId"
          @select="(id) => displayOperation(id, principal)"
        />
      </Card>
    </div>
    <Modal
      v-if="review"
      :open="true"
      :title="$t(`${key}.confirmTitle`)"
      :ok-text="$t(`${key}.confirm`)"
      :cancel-text="$t('common.cancel')"
      :ok-button-props="{
        danger: true,
        disabled: submitting || !matches(review.request),
      }"
      :mask-closable="false"
      @ok="confirmExecution"
      @cancel="review = undefined"
    >
      <Alert
        type="warning"
        show-icon
        :message="$t(`${key}.physical`)"
        class="mb-4"
      />
      <p class="break-words font-semibold">
        {{ channel?.name }} / {{ device?.device_name }} / {{ targetName }}
      </p>
      <p class="my-2 text-muted-foreground">
        {{ $t('page.control.configuration') }}
        {{ review.request.expected_configuration_revision }} ·
        {{ review.request.timeout_ms }} ms
      </p>
      <code v-if="method" class="mb-2 block break-all">
        {{ method.signature.object_id }} →
        {{ method.signature.method_id }}
      </code>
      <pre
        data-testid="confirmed-control-input"
        class="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded border p-3"
        v-text="stringifyExact(review.request.input, 2)"
      ></pre>
    </Modal>
  </Page>
</template>
