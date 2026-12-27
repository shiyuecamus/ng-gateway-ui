<script lang="ts" setup>
import type { FormOpenData } from '@vben/constants';
import type { ChannelInfo, DriverInfo, IdType, Recordable } from '@vben/types';

import type { ChangeRequest, Head } from './edits';

import type { CertificatePreviewView } from '#/api/generated/certificate-view';
import type { DriverSchemas, Node } from '#/shared/dynamic-schema';

import { nextTick, ref, shallowRef, watchEffect } from 'vue';

import { confirm, useVbenDrawer } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';
import { CollectionType } from '@vben/types';
import { get, isEqual } from '@vben/utils';

import { cloneDeep, set } from '@vben-core/shared/utils';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  DescriptionsItem,
  message,
  Select,
  Step,
  Steps,
  Tag,
} from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { fetchAllDrivers } from '#/api/core';
import { previewCertificate } from '#/api/core/certificate';
import {
  getChannelById,
  reviewCreateChannel,
  reviewUpdateChannel,
} from '#/api/core/channel';
import {
  channelCreateRequest,
  channelDriverFields,
  channelFormPolicy,
  channelUpdateRequest,
} from '#/api/core/channel-update';
import { fetchDriverSchemasById } from '#/api/core/driver';
import {
  mapChannelSchemasToForm,
  projectActiveConfig,
  sortDriverSchemas,
} from '#/shared/dynamic-schema';

import { tr } from '../../../commissioning/workspace';
import {
  useChannelBasicFormSchema,
  useConnectPolicyFormSchema,
} from '../schemas';
import { readHead } from './edits';

defineOptions({ name: 'ChannelForm' });

const emit = defineEmits<{ submit: [request: ChangeRequest] }>();
const driverNodes = ref<Node[]>([]);

const { handleRequest } = useRequestHandler();

const currentTab = ref(0);
const type = ref(FormOpenType.CREATE);
type Opening = {
  assigned: Set<string>;
  driverId: number;
  head: Head;
  implicit: { path: string; root: string; value: boolean | number | string }[];
  name: string;
  original: Record<string, unknown>;
  shown: Record<string, unknown>;
};
const opened = shallowRef<Opening>();

/** Keep the actual installed data for unchanged controls, including fields
 * absent from the UI. New form defaults do not silently become site values. */
function driverIntent(basis: Opening, edit: ChannelInfo) {
  const next = edit.driverConfig;
  if (basis.driverId !== Number(edit.driverId)) {
    return { driverConfig: next, retainedDriverFields: [] };
  }
  const unchanged = (key: string) =>
    !basis.assigned.has(key) &&
    Object.hasOwn(next, key) === Object.hasOwn(basis.shown, key) &&
    isEqual(next[key], basis.shown[key]);
  const keep = new Set(
    [...new Set([...Object.keys(basis.original), ...Object.keys(next)])].filter(
      (key) => unchanged(key),
    ),
  );
  const retainedDriverFields = Object.keys(basis.original)
    .filter((key) => keep.has(key))
    .toSorted();
  const driverConfig = Object.fromEntries(
    Object.entries(next).filter(([key]) => !keep.has(key)),
  );
  return { driverConfig, retainedDriverFields };
}
let epoch = 0;
let schemaRequest = 0;
const loadedDriver = ref<number>();
const recordId = ref<IdType>(undefined);
const loading = ref(false);
const drivers = ref<DriverInfo[]>([]);
const opcuaSelected = ref(false);
const certificateInput = ref<HTMLInputElement | null>(null);
const lastCertificate = ref<CertificatePreviewView | null>(null);

// 初始化表单
const [BasicForm, basicFormApi] = useVbenForm({
  handleSubmit: () => {
    currentTab.value = 1;
    // modalApi.close();
  },
  schema: useChannelBasicFormSchema(true),
  commonConfig: {
    labelClass: 'text-[14px] w-1/6',
  },
  submitButtonOptions: {
    content: $t('common.next'),
  },
  resetButtonOptions: {
    show: false,
  },
});

// Step 2 connect policy form
const [ConnectPolicyForm, connectPolicyFormApi] = useVbenForm({
  handleSubmit: async () => {
    currentTab.value = 2;
  },
  schema: useConnectPolicyFormSchema(),
  commonConfig: {
    labelClass: 'text-[14px] w-1/6',
  },
  handleReset: () => {
    currentTab.value = 0;
  },
  resetButtonOptions: {
    content: $t('common.previous'),
  },
  submitButtonOptions: {
    content: $t('common.next'),
  },
});

// Step 3 dynamic driver form
const [DriverForm, driverFormApi] = useVbenForm({
  handleSubmit: async (driverConfig: Recordable<unknown>) => {
    const generation = epoch;
    const basis = opened.value;
    const fields = await basicFormApi
      .merge(connectPolicyFormApi)
      .submitAllForm(true);
    if (!fields || generation !== epoch || basis !== opened.value) return;
    if (!loadedDriver.value || loadedDriver.value !== Number(fields.driverId)) {
      message.warning(tr('driverFormChanged'));
      return;
    }
    const config = {
      ...fields,
      period:
        fields.collectionType === CollectionType.Collection
          ? fields.period
          : null,
      driverConfig: projectActiveConfig(driverNodes.value, driverConfig),
    } as ChannelInfo;
    if (type.value === FormOpenType.CREATE) {
      const body = channelCreateRequest(config);
      emit('submit', {
        original: 'new',
        title: tr('editAdd', { name: config.name }),
        prepare: (query) => reviewCreateChannel(query, body),
      });
      return;
    }
    if (!basis || basis.head.channel !== Number(recordId.value)) {
      message.warning(tr('draftLost'));
      return;
    }
    const { driverConfig: supplied, retainedDriverFields } = driverIntent(
      basis,
      config,
    );
    const body = channelUpdateRequest(basis.head.channel, {
      ...config,
      driverConfig: supplied,
      retainedDriverFields,
    });
    const changes = [];
    if (basis.name !== config.name)
      changes.push({
        name: tr('channelName'),
        before: basis.name,
        after: config.name,
      });
    if (retainedDriverFields.length > 0)
      changes.push({
        name: tr('preservedDriverFields'),
        before: tr('configurationVersion', { revision: basis.head.revision }),
        after: retainedDriverFields.join(', '),
      });
    emit('submit', {
      original: [basis.head],
      title: tr('editReplace', { name: config.name }),
      fields: changes,
      prepare: (query) => reviewUpdateChannel(query, body),
    });
  },
  schema: [],
  commonConfig: {
    labelClass: 'text-[14px] shrink-0 break-normal',
    labelWidth: 110,
  },
  handleReset: () => {
    currentTab.value = 1;
  },
  resetButtonOptions: {
    content: $t('common.previous'),
  },
  wrapperClass: 'grid-cols-2 md:grid-cols-2 lg:grid-cols-2',
});

/** Only scalar controls backed by a missing root can turn a displayed default
 * into an explicit assignment. Observe these leaves, never the entire driver
 * configuration or an unmounted branch with large report bindings. */
watchEffect(() => {
  const basis = opened.value;
  if (
    !basis ||
    loading.value ||
    currentTab.value !== 2 ||
    loadedDriver.value !== basis.driverId
  )
    return;
  for (const { path, root, value } of basis.implicit) {
    if (basis.assigned.has(root)) continue;
    const edited: unknown = get(driverFormApi.form.values, path);
    if (edited !== undefined && edited !== value) basis.assigned.add(root);
  }
});

const [Modal, modalApi] = useVbenDrawer({
  class: 'w-[920px] max-w-[calc(100vw-2rem)]',
  destroyOnClose: true,
  footer: false,
  onCancel() {
    modalApi.close();
  },
  onConfirm: async () => {
    // modalApi.close();
  },
  onOpenChange: async (isOpen: boolean) => {
    if (!isOpen) {
      epoch++;
      loadedDriver.value = undefined;
      schemaRequest++;
      opened.value = undefined;
      return;
    }
    await nextTick();
    await init();
  },
});

async function init() {
  const current = ++epoch;
  currentTab.value = 0;
  loadedDriver.value = undefined;
  schemaRequest++;
  opened.value = undefined;
  const { type: t, id: i } = modalApi.getData<FormOpenData>();
  type.value = t;
  recordId.value = i;
  basicFormApi.setState({
    schema: useChannelBasicFormSchema(t === FormOpenType.CREATE),
  });

  await handleRequest(
    () => fetchAllDrivers(),
    (data: DriverInfo[]) => {
      drivers.value = data;
    },
  );

  if (current !== epoch) return;
  if (t === FormOpenType.EDIT) {
    loading.value = true;
    await handleRequest(
      () => getChannelById(recordId.value as IdType),
      async (data) => {
        if (current !== epoch || data.id !== Number(i)) return;
        const basis = readHead(data);
        await onDriverIdChange(data.driver_id);
        if (current !== epoch) return;
        if (loadedDriver.value !== data.driver_id) {
          loading.value = false;
          message.warning(tr('driverFormChanged'));
          return;
        }
        basicFormApi.setValues({
          name: data.name,
          driverId: data.driver_id,
          collectionType: data.collection_type,
          period: data.period,
          reportType: data.report_type,
        });
        // The connect policy form schema uses nested field names like:
        // `connectionPolicy.backoff.maxAttempts`, so we must wrap values.
        connectPolicyFormApi.setValues({
          connectionPolicy: channelFormPolicy(data.connection_policy),
        });
        const original = channelDriverFields(data.driver_config);
        await driverFormApi.setValues(cloneDeep(original));
        const shown = await driverFormApi.getValues();
        if (current !== epoch) return;
        const snapshot = cloneDeep(
          projectActiveConfig(driverNodes.value, shown),
        );
        const implicit: Opening['implicit'] = [];
        for (const { fieldName: path } of driverFormApi.state?.schema ?? []) {
          const root = path.split('.', 1)[0];
          if (!root || Object.hasOwn(original, root)) continue;
          const value: unknown = get(snapshot, path);
          if (
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean'
          ) {
            implicit.push({ path, root, value });
          }
        }
        opened.value = {
          head: basis,
          driverId: data.driver_id,
          name: data.name,
          original,
          shown: snapshot,
          implicit,
          assigned: new Set(),
        };
        loading.value = false;
      },
      (error) => {
        loading.value = false;
        console.error(
          error?.response?.data?.message ?? error?.message ?? 'Request failed',
        );
      },
    );
  }
}

function filterOption(
  input: string,
  option: undefined | { label?: string },
): boolean {
  return option?.label?.toLowerCase().includes(input.toLowerCase()) ?? false;
}

async function onDriverIdChange(selection: unknown) {
  const request = ++schemaRequest;
  loadedDriver.value = undefined;
  const id =
    typeof selection === 'number' || typeof selection === 'string'
      ? selection
      : undefined;
  opcuaSelected.value =
    drivers.value
      .find((driver) => driver.id === id)
      ?.driverType?.startsWith('opcua') ?? false;
  lastCertificate.value = null;
  if (id === undefined || id === null) {
    driverNodes.value = [];
    driverFormApi.updateSchema([]);
    return;
  }
  await handleRequest(
    () => fetchDriverSchemasById(id as unknown as IdType),
    async (schemas: DriverSchemas) => {
      await nextTick();
      if (request !== schemaRequest) return;
      const sorted = sortDriverSchemas(schemas);
      driverNodes.value = sorted.channel;
      const formSchemas = mapChannelSchemasToForm(sorted);
      // A direct selection of an already shown enum value need not emit a
      // model change. Preserve that explicit choice without marking focus.
      for (const item of formSchemas) {
        if (
          item.component !== 'Select' ||
          typeof item.componentProps === 'function'
        )
          continue;
        const path = item.fieldName;
        item.componentProps = {
          ...item.componentProps,
          onSelect: () => {
            const base = opened.value;
            if (
              !base ||
              request !== schemaRequest ||
              currentTab.value !== 2 ||
              loading.value ||
              loadedDriver.value !== base.driverId
            )
              return;
            const match = base.implicit.find((item) => item.path === path);
            if (match) base.assigned.add(match.root);
          },
        };
      }
      // Update dynamic schema first, then apply defaults
      driverFormApi.setState({ schema: formSchemas });
      const defaults: Record<string, any> = {};
      for (const item of formSchemas) {
        if (item && item.fieldName && item.defaultValue !== undefined) {
          set(defaults, item.fieldName, item.defaultValue);
        }
      }
      await driverFormApi.resetForm({ values: defaults });
      if (request === schemaRequest) loadedDriver.value = Number(id);
    },
  );
}

async function onCertificateSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !opcuaSelected.value) return;
  try {
    const preview = await previewCertificate(file);
    if (!preview.valid_now || preview.application_uris.length === 0) {
      message.error($t('page.southward.channel.certificate.invalidIdentity'));
      return;
    }
    const values = await driverFormApi.getValues();
    const existing = values?.trustedServerCerts ?? [];
    if (
      !Array.isArray(existing) ||
      existing.some((pin) => typeof pin !== 'string')
    ) {
      message.error($t('page.southward.channel.certificate.invalidExisting'));
      return;
    }
    const approved = await confirm({
      title: $t('page.southward.channel.certificate.confirmTitle'),
      icon: 'warning',
      content: $t('page.southward.channel.certificate.confirmContent', {
        subject: preview.subject,
        fingerprint: preview.sha256_hex,
      }),
    }).then(
      () => true,
      () => false,
    );
    if (!approved) return;
    if (existing.includes(preview.der_base64)) {
      message.info($t('page.southward.channel.certificate.alreadyAdded'));
      return;
    }
    await driverFormApi.setValues({
      trustedServerCerts: [...existing, preview.der_base64],
    });
    lastCertificate.value = preview;
    message.success($t('page.southward.channel.certificate.added'));
  } catch {
    message.error($t('page.southward.channel.certificate.previewFailed'));
  }
}
</script>

<template>
  <Modal>
    <Steps :current="currentTab" class="steps">
      <Step :title="$t('page.southward.form.step1')" />
      <Step :title="$t('page.southward.form.step2')" />
      <Step :title="$t('page.southward.form.step3')" />
    </Steps>
    <div class="p-4">
      <Card v-show="currentTab === 0">
        <BasicForm>
          <template #driverId="slotProps">
            <Select
              v-bind="slotProps"
              @change="onDriverIdChange"
              :allow-clear="true"
              :show-search="true"
              :filter-option="filterOption"
              :placeholder="
                $t('ui.placeholder.selectWithName', {
                  name: $t('page.southward.channel.driver'),
                })
              "
              :options="
                drivers.map((v) => ({
                  displayLabel: `${v.name} ${v.version}`,
                  label: v.name,
                  value: v.id,
                  version: v.version,
                }))
              "
              option-label-prop="displayLabel"
            >
              <template #option="item">
                <div class="flex items-center justify-between">
                  <span>{{ item.label }}</span>
                  <Tag color="lime">{{ item.version }}</Tag>
                </div>
              </template>
            </Select>
          </template>
        </BasicForm>
      </Card>

      <div v-show="currentTab === 1" class="space-y-4">
        <Card>
          <ConnectPolicyForm />
        </Card>
      </div>

      <div v-show="currentTab === 2" class="space-y-4">
        <Card>
          <div v-if="opcuaSelected" class="mb-4 space-y-3">
            <Alert
              type="info"
              show-icon
              :message="$t('page.southward.channel.certificate.instructions')"
            />
            <input
              ref="certificateInput"
              class="hidden"
              type="file"
              accept=".cer,.crt,.der,.pem,application/pkix-cert"
              @change="onCertificateSelected"
            />
            <Button @click="certificateInput?.click()">
              {{ $t('page.southward.channel.certificate.upload') }}
            </Button>
            <Descriptions
              v-if="lastCertificate"
              bordered
              :column="1"
              size="small"
            >
              <DescriptionsItem label="Subject">
                {{ lastCertificate.subject }}
              </DescriptionsItem>
              <DescriptionsItem label="ApplicationUri">
                {{ lastCertificate.application_uris.join(', ') }}
              </DescriptionsItem>
              <DescriptionsItem label="SHA-256">
                <code class="break-all">{{ lastCertificate.sha256_hex }}</code>
              </DescriptionsItem>
            </Descriptions>
          </div>
          <DriverForm />
        </Card>
      </div>
    </div>
  </Modal>
</template>

<style scoped></style>
