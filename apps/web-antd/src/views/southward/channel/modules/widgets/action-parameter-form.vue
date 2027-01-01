<script lang="ts" setup>
import type { Recordable } from '@vben/types';

import type { ActionInfo } from '#/api/core/action-configuration';
import type { Node } from '#/shared/dynamic-schema';

import { computed, nextTick, ref, shallowRef, watch } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { IconifyIcon } from '@vben/icons';
import { DataType } from '@vben/types';

import { cloneDeep, isNullOrUndefined } from '@vben-core/shared/utils';

import { Card } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  configurationForm,
  parameterSelectorChanges,
  projectActiveConfig,
  valueFields,
} from '#/shared/dynamic-schema';
import {
  boundInput,
  isNumericKind,
  numericInput,
  numericText,
} from '#/shared/scalar';

import { useActionParameterBasicFormSchema } from '../schemas/form';

type ActionParameter = ActionInfo['inputs'][number];

defineOptions({ name: 'ActionParameterForm' });

const emit = defineEmits<{
  (
    event: 'submit',
    type: FormOpenType,
    index: null | number,
    value: ActionParameter,
  ): void;
}>();

const formType = ref<FormOpenType>(FormOpenType.CREATE);
const editingIndex = ref<null | number>(null);
const driverSchemasRef = shallowRef<Node[]>([]);
const parameterRef = shallowRef<ActionParameter | null>(null);

const hasDriverSchema = computed(() => driverSchemasRef.value.length > 0);

const [ParameterForm, parameterFormApi] = useVbenForm({
  handleValuesChange(values, changed) {
    if (changed.includes('dataType')) {
      const active = valueFields(driverSchemasRef.value, {
        param_data_type: values.dataType,
      });
      const creating = parameterRef.value === null;
      driverFormApi.setState({
        schema: configurationForm(active, creating).schema,
      });
      const form = driverFormApi.form;
      if (form.values) {
        for (const [path, value] of parameterSelectorChanges(
          active,
          form.values,
          creating,
        ))
          form.setFieldValue(path, value, false);
      }
    }
  },
  schema: useActionParameterBasicFormSchema(),
  showDefaultActions: false,
  commonConfig: {
    labelClass: 'text-[14px] w-1/4',
  },
});

const [DriverForm, driverFormApi] = useVbenForm({
  schema: [],
  showDefaultActions: false,
  commonConfig: {
    labelClass: 'text-[14px] w-1/4',
  },
  wrapperClass: 'grid-cols-2 md:grid-cols-2 lg:grid-cols-2',
});

watch(
  () => parameterRef.value,
  async (current) => {
    const baseValues = current
      ? {
          name: current.name,
          key: current.key,
          dataType: current.dataType,
          transformDataType: current.transformDataType,
          transformScale: current.transformScale,
          transformOffset: current.transformOffset,
          transformNegate: current.transformNegate,
          required: current.required ?? false,
          defaultValue: isNullOrUndefined(current.defaultValue)
            ? undefined
            : numericText(current.defaultValue),
          minValue: isNullOrUndefined(current.minValue)
            ? undefined
            : numericText(current.minValue),
          maxValue: isNullOrUndefined(current.maxValue)
            ? undefined
            : numericText(current.maxValue),
        }
      : {
          required: false,
          transformDataType: undefined,
          transformScale: undefined,
          transformOffset: undefined,
          transformNegate: false,
        };
    await parameterFormApi.resetForm({ values: baseValues });
  },
  { immediate: true },
);

watch(
  [() => driverSchemasRef.value, () => parameterRef.value],
  async ([schemas, current]) => {
    const { schema, defaults } = configurationForm(
      valueFields(schemas, { param_data_type: current?.dataType }),
      current === null,
    );
    driverFormApi.setState({ schema });
    await nextTick();
    if (driverSchemasRef.value !== schemas || current !== parameterRef.value)
      return;
    await driverFormApi.resetForm({
      values: current ? cloneDeep(current.driverConfig ?? {}) : defaults,
    });
  },
  { immediate: true },
);

const [ParameterDrawer, parameterDrawerApi] = useVbenDrawer({
  class: 'w-[920px] max-w-[calc(100vw-2rem)]',
  destroyOnClose: true,
  showConfirmButton: true,
  onCancel() {
    parameterDrawerApi.close();
  },
  onConfirm: async () => {
    await handleSubmit();
  },
  onOpenChange: async (isOpen: boolean) => {
    if (!isOpen) return;
    await nextTick();
    await init();
  },
});

async function init() {
  const data = parameterDrawerApi.getData<{
    driverSchemas: Node[];
    index: null | number;
    parameter: ActionParameter | null;
    type: FormOpenType;
  }>();

  formType.value = data?.type ?? FormOpenType.CREATE;
  editingIndex.value = typeof data?.index === 'number' ? data.index : null;
  driverSchemasRef.value = data?.driverSchemas ?? [];
  parameterRef.value = data?.parameter ?? null;
}

async function handleSubmit() {
  const baseValues = (await parameterFormApi.validateAndSubmitForm()) as
    | Recordable<any>
    | undefined;
  if (!baseValues) {
    return;
  }

  let driverValues: Record<string, unknown> = {};
  if (hasDriverSchema.value) {
    const driverResult = await driverFormApi.validateAndSubmitForm();
    if (!driverResult) {
      return;
    }
    driverValues = projectActiveConfig(
      valueFields(driverSchemasRef.value, {
        param_data_type: baseValues.dataType,
      }),
      driverResult,
    );
  }

  const kind = baseValues.transformDataType ?? baseValues.dataType;
  const submitted = baseValues.defaultValue;
  let defaultValue = null;
  if (!isNullOrUndefined(submitted)) {
    if (kind === DataType.Boolean) defaultValue = submitted === 'true';
    else if (isNumericKind(kind)) defaultValue = numericInput(kind, submitted);
    else defaultValue = submitted;
    if (defaultValue === undefined) return;
  }
  emit('submit', formType.value, editingIndex.value, {
    ...baseValues,
    defaultValue,
    minValue: boundInput(kind, baseValues.minValue),
    maxValue: boundInput(kind, baseValues.maxValue),
    driverConfig: cloneDeep(driverValues),
  } as ActionParameter);
}
</script>

<template>
  <ParameterDrawer>
    <div class="space-y-4 p-4">
      <Card size="small">
        <template #title>
          <div class="flex items-center gap-2">
            <IconifyIcon class="size-4" icon="mdi:information-outline" />
            {{ $t('page.southward.point.basic') }}
          </div>
        </template>
        <ParameterForm />
      </Card>
      <Card v-show="hasDriverSchema" size="small">
        <template #title>
          <div class="flex items-center gap-2">
            <IconifyIcon class="size-4" icon="mdi:cog-outline" />
            {{ $t('page.southward.point.driver') }}
          </div>
        </template>
        <DriverForm v-if="hasDriverSchema" />
      </Card>
    </div>
  </ParameterDrawer>
</template>
