<script lang="ts" setup>
import type { FormOpenData } from '@vben/constants';
import type { IdType } from '@vben/types';

import { nextTick, onBeforeUnmount, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';

import { Alert, Button, message, Spin } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { createAppSub, fetchAppSubs, updateAppSub } from '#/api';

import { useSubscriptionFormSchema } from '../schemas/form';
import DeviceDirectoryPicker from './device-directory-picker.vue';

const emit = defineEmits<{
  submitted: [];
}>();
let initialization: AbortController | undefined;
onBeforeUnmount(() => initialization?.abort());

const { handleRequest } = useRequestHandler();

const loading = ref(false);
const saving = ref(false);
const selectionLoaded = ref(false);
const duplicateSelection = ref(false);
const appId = ref<IdType>();
const appName = ref('');
const subscriptionId = ref<IdType>();

const [Form, formApi] = useVbenForm({
  schema: useSubscriptionFormSchema(),
  showDefaultActions: false,
  handleSubmit,
  submitButtonOptions: {
    show: false,
  },
  resetButtonOptions: {
    show: false,
  },
});

const [Modal, modalApi] = useVbenModal({
  class: 'w-1/2',
  destroyOnClose: true,
  closeOnClickModal: false,
  fullscreen: false,
  fullscreenButton: false,
  onCancel() {
    modalApi.close();
  },
  onConfirm: async () => {
    await formApi.validateAndSubmitForm();
  },
  async onOpenChange(isOpen) {
    initialization?.abort();
    if (!isOpen) return;
    await nextTick();
    await init();
  },
});

async function init() {
  const controller = new AbortController();
  initialization = controller;
  const data = modalApi.getData<FormOpenData & { name?: string }>();
  appId.value = data?.id;
  appName.value = data?.name ?? '';
  subscriptionId.value = undefined;
  selectionLoaded.value = false;
  duplicateSelection.value = false;
  loading.value = true;
  await formApi.resetForm();
  try {
    const loaded = await loadSubscription(controller.signal);
    if (!controller.signal.aborted) selectionLoaded.value = loaded;
    if (!controller.signal.aborted) await formApi.resetValidate();
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

async function loadSubscription(signal: AbortSignal) {
  if (appId.value === undefined || appId.value === null) return false;
  const response = await handleRequest(
    () => fetchAppSubs(appId.value, signal),
    async (resp) => {
      if (signal.aborted) return;
      if (resp.records.length > 1) {
        duplicateSelection.value = true;
        return;
      }
      const record = resp?.records[0];
      if (!record) {
        subscriptionId.value = undefined;
        return;
      }
      subscriptionId.value = record.id;
      await formApi.setValues(
        {
          allDevices: record.all_devices,
          deviceIds: record.device_ids ?? [],
          priority: record.priority,
        },
        false,
      );
    },
  );
  return response !== null && !duplicateSelection.value;
}

async function handleSubmit(values: Record<string, any>) {
  if (
    !selectionLoaded.value ||
    appId.value === undefined ||
    appId.value === null
  ) {
    message.error($t('common.error.unknown'));
    return;
  }

  const allDevices = values.allDevices ?? false;
  const deviceIds: null | number[] = allDevices
    ? null
    : (values.deviceIds ?? []);
  if (deviceIds?.length === 0) {
    message.warning(
      $t('page.northward.app.subscriptionForm.validation.deviceRequired'),
    );
    return;
  }

  const priority = values.priority ?? 0;

  saving.value = true;
  const action =
    subscriptionId.value === undefined || subscriptionId.value === null
      ? () =>
          createAppSub({
            app_id: Number(appId.value),
            all_devices: allDevices,
            device_ids: deviceIds,
            priority,
          })
      : () =>
          updateAppSub({
            id: Number(subscriptionId.value),
            all_devices: allDevices,
            device_ids: deviceIds,
            priority,
          });

  await handleRequest(
    action,
    () => {
      message.success($t('common.action.saveSuccess'));
      emit('submitted');
      modalApi.close();
    },
    (error) => {
      console.error(
        error?.response?.data?.message ?? error?.message ?? 'Request failed',
      );
    },
  ).finally(() => {
    saving.value = false;
  });
}
</script>

<template>
  <Modal>
    <Spin :spinning="loading">
      <Alert
        v-if="!loading && !selectionLoaded"
        type="error"
        :message="
          duplicateSelection
            ? $t('page.northward.app.subscriptionForm.duplicateSelection')
            : $t('common.error.unknown')
        "
      >
        <template #action>
          <Button size="small" @click="init">
            {{ $t('page.northward.app.subscriptionForm.retry') }}
          </Button>
        </template>
      </Alert>
      <Form v-else>
        <template #deviceIds="slotProps">
          <DeviceDirectoryPicker v-if="!loading" v-bind="slotProps" />
        </template>
      </Form>
    </Spin>
  </Modal>
</template>
