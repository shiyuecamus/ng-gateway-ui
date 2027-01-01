<script lang="ts" setup>
import type { IdType, PointInfo } from '@vben/types';

import type { PointDetailView } from '#/api/generated/point-detail-view';
import type { DynamicSchemas, Node } from '#/shared/dynamic-schema';

import { nextTick, ref, shallowRef } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { useRequestHandler } from '@vben/hooks';
import { IconifyIcon } from '@vben/icons';

import { isNullOrUndefined } from '@vben-core/shared/utils';

import { Card } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { fetchDriverSchemasById } from '#/api/core/driver';
import { getPointById } from '#/api/core/point';
import {
  configurationForm,
  projectActiveConfig,
  sortDynamicSchemas,
  valueFields,
} from '#/shared/dynamic-schema';
import { boundInput, numericText } from '#/shared/scalar';

import { usePointBasicFormSchema } from '../schemas/form';

defineOptions({ name: 'PointForm' });

const emit = defineEmits<{
  submit: [
    type: FormOpenType,
    id: IdType,
    values: PointInfo,
    original?: PointDetailView,
  ];
}>();

const { handleRequest } = useRequestHandler();

const type = ref(FormOpenType.CREATE);
const recordId = ref<IdType>(undefined);
const deviceId = ref<IdType>(undefined);
const driverId = ref<IdType>(undefined);
const hasDriverSchema = ref(false);
const original = shallowRef<PointDetailView>();
let generation = 0;
const pointSchemas = shallowRef<Node[]>([]);
function installPointFields(access: unknown, dataType: unknown) {
  const form = configurationForm(
    valueFields(pointSchemas.value, {
      access_mode: access,
      data_type: dataType,
    }),
    type.value === FormOpenType.CREATE,
  );
  hasDriverSchema.value = form.schema.length > 0;
  driverFormApi.setState({ schema: form.schema });
  return form.defaults;
}

const [BasicForm, basicFormApi] = useVbenForm({
  handleValuesChange(values, changed) {
    if (changed.includes('accessMode') || changed.includes('dataType'))
      installPointFields(values.accessMode, values.dataType);
  },
  schema: usePointBasicFormSchema(),
  showDefaultActions: false,
  commonConfig: {
    labelClass: 'text-[14px] w-1/6',
  },
});

const [DriverForm, driverFormApi] = useVbenForm({
  schema: [],
  showDefaultActions: false,
  commonConfig: {
    labelClass: 'text-[14px] w-1/6',
  },
  wrapperClass: 'grid-cols-2 md:grid-cols-2 lg:grid-cols-2',
});

const [Modal, modalApi] = useVbenDrawer({
  class: 'w-[920px] max-w-[calc(100vw-2rem)]',
  destroyOnClose: true,
  showConfirmButton: true,
  onCancel() {
    modalApi.close();
  },
  onConfirm: async () => {
    const cycle = generation;
    const base = await basicFormApi.validateAndSubmitForm();
    const driverConfig = await driverFormApi.validateAndSubmitForm();
    if (
      generation !== cycle ||
      !base ||
      !driverConfig ||
      (type.value === FormOpenType.EDIT && !original.value)
    )
      return;
    emit(
      'submit',
      type.value,
      recordId.value,
      {
        deviceId: deviceId.value as IdType,
        ...base,
        minValue: boundInput(
          base.transformDataType ?? base.dataType,
          base.minValue,
        ),
        maxValue: boundInput(
          base.transformDataType ?? base.dataType,
          base.maxValue,
        ),
        driverConfig: projectActiveConfig(
          valueFields(pointSchemas.value, {
            access_mode: base.accessMode,
            data_type: base.dataType,
          }),
          driverConfig,
        ),
      } as PointInfo,
      original.value,
    );
  },
  onOpenChange: async (isOpen: boolean) => {
    if (!isOpen) {
      generation++;
      original.value = undefined;
      return;
    }
    await nextTick();
    await init();
  },
});

async function init() {
  const cycle = ++generation;
  original.value = undefined;
  const data = modalApi.getData<{
    deviceId: IdType;
    driverId: IdType;
    id?: IdType;
    type: FormOpenType;
  }>();

  type.value = data.type;
  recordId.value = data.id;
  deviceId.value = data.deviceId;
  driverId.value = data.driverId;

  await basicFormApi.resetForm();
  await driverFormApi.resetForm();
  await loadDriverSchema(driverId.value, cycle);
  if (cycle !== generation) return;

  if (type.value === FormOpenType.EDIT && recordId.value !== undefined) {
    await handleRequest(
      () => getPointById(recordId.value),
      async (point) => {
        if (
          cycle !== generation ||
          point.id !== Number(data.id) ||
          point.device_id !== Number(data.deviceId)
        )
          return;
        original.value = structuredClone(point);
        await basicFormApi.setValues({
          id: point.id,
          name: point.name,
          key: point.key,
          type: point.type,
          dataType: point.data_type,
          accessMode: point.access_mode,
          unit: point.unit,
          minValue: isNullOrUndefined(point.min_value)
            ? undefined
            : numericText(point.min_value),
          maxValue: isNullOrUndefined(point.max_value)
            ? undefined
            : numericText(point.max_value),
          transformDataType: point.transform_data_type,
          transformScale: point.transform_scale,
          transformOffset: point.transform_offset,
          transformNegate: point.transform_negate,
        });
        installPointFields(point.access_mode, point.data_type);
        await nextTick();
        if (cycle !== generation) return;
        const config = point.driver_config;
        if (config && typeof config === 'object' && !Array.isArray(config)) {
          await driverFormApi.resetForm({ values: structuredClone(config) });
        }
      },
    );
  }
}

async function loadDriverSchema(id: IdType, cycle: number) {
  hasDriverSchema.value = false;
  pointSchemas.value = [];
  driverFormApi.setState({ schema: [] });
  await nextTick();
  await driverFormApi.resetForm();

  if (id === undefined || id === null) return;

  await handleRequest(
    () => fetchDriverSchemasById(id),
    async (schemas: DynamicSchemas) => {
      if (cycle !== generation) return;
      const sorted = sortDynamicSchemas(schemas);
      basicFormApi.setState({
        schema: usePointBasicFormSchema(
          sorted.control_restriction === 'read_only',
        ),
      });
      pointSchemas.value = sorted.point;
      const defaults = installPointFields(undefined, undefined);
      await nextTick();
      if (cycle === generation)
        await driverFormApi.resetForm({ values: defaults });
    },
  );
}
</script>

<template>
  <Modal>
    <div class="space-y-4 p-4">
      <Card size="small">
        <template #title>
          <div class="flex items-center gap-2">
            <IconifyIcon class="size-4" icon="mdi:information-outline" />
            {{ $t('page.southward.point.basic') }}
          </div>
        </template>
        <BasicForm />
      </Card>
      <Card v-show="hasDriverSchema" size="small">
        <template #title>
          <div class="flex items-center gap-2">
            <IconifyIcon class="size-4" icon="mdi:cog-outline" />
            {{ $t('page.southward.point.driver') }}
          </div>
        </template>
        <DriverForm />
      </Card>
    </div>
  </Modal>
</template>
