import type { VbenFormSchema as FormSchema } from '@vben/common-ui';

import type { ZodTypeAny } from '#/adapter/form';

import { $t } from '@vben/locales';
import {
  CollectionType,
  CommonStatus,
  DataType,
  ReportType,
} from '@vben/types';

import { z } from '#/adapter/form';
import { formRange, isCanonicalBinary, isNumericKind } from '#/shared/scalar';

import {
  accessModeOptions,
  collectionTypeOptions,
  dataPointTypeOptions,
  dataTypeOptions,
  reportTypeOptions,
} from './options';

export function useChannelBasicFormSchema(creating: boolean): FormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: {
        clearable: true,
        placeholder: $t('ui.placeholder.inputWithName', {
          name: $t('page.southward.channel.name'),
        }),
      },
      fieldName: 'name',
      label: $t('page.southward.channel.name'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'driverId',
      label: $t('page.southward.channel.driver'),
      rules: 'required',
      controlClass: 'w-full',
    },
    ...(creating
      ? [
          {
            component: 'Select' as const,
            componentProps: {
              options: [
                {
                  label: $t('common.status.enabled'),
                  value: CommonStatus.ENABLED,
                },
                {
                  label: $t('common.status.disabled'),
                  value: CommonStatus.DISABLED,
                },
              ],
            },
            defaultValue: CommonStatus.ENABLED,
            fieldName: 'status',
            label: $t('common.status.title'),
            rules: 'required',
          },
        ]
      : []),
    {
      component: 'Select',
      componentProps: {
        clearable: true,
        placeholder: $t('ui.placeholder.selectWithName', {
          name: $t('page.southward.channel.collectionType.title'),
        }),
        options: collectionTypeOptions(),
      },
      fieldName: 'collectionType',
      label: $t('page.southward.channel.collectionType.title'),
      rules: 'required',
      controlClass: 'w-full',
      defaultValue: CollectionType.Collection,
    },
    {
      component: 'InputNumber',
      fieldName: 'period',
      label: $t('page.southward.channel.period'),
      help: $t('ui.help.unitWithName', {
        unit: $t('ui.unit.milliseconds'),
      }),
      controlClass: 'w-full',
      dependencies: {
        triggerFields: ['collectionType'],
        if: (values) => {
          return values.collectionType === CollectionType.Collection;
        },
        rules: (values) => {
          return values.collectionType === CollectionType.Collection
            ? 'required'
            : null;
        },
      },
    },
    {
      component: 'Select',
      componentProps: {
        clearable: true,
        placeholder: $t('ui.placeholder.selectWithName', {
          name: $t('page.southward.channel.reportType.title'),
        }),
        options: reportTypeOptions(),
      },
      fieldName: 'reportType',
      label: $t('page.southward.channel.reportType.title'),
      rules: 'required',
      controlClass: 'w-full',
      defaultValue: ReportType.Change,
    },
  ];
}

export function useSubDeviceBasicFormSchema(): FormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'deviceName',
      label: $t('page.southward.device.name'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'deviceType',
      label: $t('page.southward.device.type'),
      rules: 'required',
    },
  ];
}

function endpoint(
  fieldName: 'maxValue' | 'minValue',
  label: string,
): FormSchema {
  return {
    component: 'Input',
    controlClass: 'w-full',
    fieldName,
    label,
    dependencies: {
      triggerFields: [
        'dataType',
        'transformDataType',
        fieldName === 'maxValue' ? 'minValue' : 'maxValue',
      ],
      rules: (values) => {
        const kind = values.transformDataType ?? values.dataType;
        return z
          .unknown()
          .refine(
            (value) =>
              formRange(
                kind,
                fieldName === 'minValue' ? value : values.minValue,
                fieldName === 'maxValue' ? value : values.maxValue,
              ),
            $t('page.deviceOperations.numericBounds'),
          );
      },
    },
  };
}

export function usePointBasicFormSchema(readOnly = false): FormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('page.southward.point.name'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'key',
      label: $t('page.southward.point.key'),
      rules: 'required',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: dataPointTypeOptions(),
      },
      fieldName: 'type',
      label: $t('page.southward.point.type'),
      rules: 'required',
      controlClass: 'w-full',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: dataTypeOptions(),
      },
      fieldName: 'dataType',
      label: $t('page.southward.point.dataType'),
      rules: 'required',
      controlClass: 'w-full',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: accessModeOptions().filter(
          (item) => !readOnly || item.value === 0,
        ),
      },
      fieldName: 'accessMode',
      label: $t('page.southward.point.accessMode'),
      rules: 'required',
      controlClass: 'w-full',
    },
    {
      component: 'Input',
      fieldName: 'unit',
      label: $t('page.southward.point.unit'),
    },
    endpoint('minValue', $t('page.southward.point.minValue')),
    endpoint('maxValue', $t('page.southward.point.maxValue')),
    {
      component: 'Divider',
      fieldName: 'transformDivider',
      hideLabel: true,
      renderComponentContent() {
        return {
          default: () => $t('page.southward.point.transform'),
        };
      },
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: dataTypeOptions(),
      },
      fieldName: 'transformDataType',
      label: $t('page.southward.point.logicalDataType'),
      controlClass: 'w-full',
    },
    {
      component: 'InputNumber',
      fieldName: 'transformScale',
      label: $t('page.southward.point.scale'),
      controlClass: 'w-full',
    },
    {
      component: 'InputNumber',
      fieldName: 'transformOffset',
      label: $t('page.southward.point.transformOffset'),
      controlClass: 'w-full',
    },
    {
      component: 'Switch',
      fieldName: 'transformNegate',
      label: $t('page.southward.point.transformNegate'),
      defaultValue: false,
    },
  ];
}

export function useActionBasicFormSchema(): FormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('page.southward.action.name'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'command',
      label: $t('page.southward.action.command'),
      rules: 'required',
    },
  ];
}

export function useActionParameterBasicFormSchema(): FormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('page.southward.action.parameter.name'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'key',
      label: $t('page.southward.action.parameter.key'),
      rules: 'required',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: dataTypeOptions(),
      },
      controlClass: 'w-full',
      fieldName: 'dataType',
      label: $t('page.southward.action.parameter.dataType'),
      rules: 'required',
    },
    {
      component: 'Switch',
      fieldName: 'required',
      label: $t('page.southward.action.parameter.required'),
      defaultValue: false,
    },
    {
      component: 'Input',
      fieldName: 'defaultValue',
      label: $t('page.southward.action.parameter.defaultValue'),
      dependencies: {
        // 需要在以下字段变化时重新计算默认值的校验规则
        triggerFields: [
          'required',
          'dataType',
          'transformDataType',
          'minValue',
          'maxValue',
        ],
        rules: (values) => {
          const kind = values.transformDataType ?? values.dataType;
          const isRequired = values.required === false;
          let schema: ZodTypeAny;
          if (isNumericKind(kind)) {
            schema = z
              .string()
              .refine(
                (value) =>
                  formRange(kind, values.minValue, values.maxValue, value),
                $t('page.deviceOperations.numericBounds'),
              );
          } else {
            switch (kind) {
              case DataType.Binary: {
                schema = z
                  .string()
                  .refine(
                    isCanonicalBinary,
                    $t('page.deviceOperations.binary'),
                  );
                break;
              }
              case DataType.Boolean: {
                schema = z.enum(['true', 'false']);
                break;
              }
              case DataType.Int64:
              case DataType.Int128:
              case DataType.Timestamp:
              case DataType.UInt64: {
                schema = z
                  .string()
                  .refine(
                    (value) =>
                      formRange(kind, values.minValue, values.maxValue, value),
                    $t('page.deviceOperations.exactInteger'),
                  );
                break;
              }
              case DataType.String: {
                schema = z.string();
                break;
              }
              default: {
                schema = z.never();
              }
            }
          }
          if (isRequired) {
            return schema.refine(
              (v: unknown) => v !== undefined && v !== null,
              {
                message: $t('ui.formRules.required', [
                  $t('page.southward.action.parameter.defaultValue'),
                ]),
              },
            );
          }
          // 当 required=true 时，允许 defaultValue 为 null 或对应类型的值
          return schema.nullable().optional();
        },
      },
      controlClass: 'w-full jse-theme-dark',
    },
    endpoint('minValue', $t('page.southward.action.parameter.minValue')),
    endpoint('maxValue', $t('page.southward.action.parameter.maxValue')),
    {
      component: 'Divider',
      fieldName: 'actionParamTransformDivider',
      hideLabel: true,
      renderComponentContent() {
        return {
          default: () => $t('page.southward.action.parameter.transform'),
        };
      },
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: dataTypeOptions(),
      },
      controlClass: 'w-full',
      fieldName: 'transformDataType',
      label: $t('page.southward.action.parameter.logicalDataType'),
    },
    {
      component: 'InputNumber',
      controlClass: 'w-full',
      fieldName: 'transformScale',
      label: $t('page.southward.action.parameter.scale'),
    },
    {
      component: 'InputNumber',
      controlClass: 'w-full',
      fieldName: 'transformOffset',
      label: $t('page.southward.action.parameter.transformOffset'),
    },
    {
      component: 'Switch',
      fieldName: 'transformNegate',
      label: $t('page.southward.action.parameter.transformNegate'),
      defaultValue: false,
    },
  ];
}

export function useConnectPolicyFormSchema(): FormSchema[] {
  return [
    // Connection timeouts
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.connectTimeoutMs',
      label: $t('page.southward.channel.connectPolicy.connectTimeout'),
      help: $t('ui.help.unitWithName', { unit: $t('ui.unit.milliseconds') }),
      controlClass: 'w-full',
      componentProps: { min: 1 },
      rules: 'required',
      defaultValue: 10_000,
    },
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.readTimeoutMs',
      label: $t('page.southward.channel.connectPolicy.readTimeout'),
      help: $t('ui.help.unitWithName', { unit: $t('ui.unit.milliseconds') }),
      controlClass: 'w-full',
      componentProps: { min: 1 },
      rules: 'required',
      defaultValue: 10_000,
    },
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.writeTimeoutMs',
      label: $t('page.southward.channel.connectPolicy.writeTimeout'),
      help: $t('ui.help.unitWithName', { unit: $t('ui.unit.milliseconds') }),
      controlClass: 'w-full',
      componentProps: { min: 1 },
      rules: 'required',
      defaultValue: 10_000,
    },
    {
      component: 'Divider',
      fieldName: 'backoffDivider',
      hideLabel: true,
      renderComponentContent() {
        return {
          default: () =>
            $t('page.southward.channel.connectPolicy.backoff.title'),
        };
      },
    },
    // Backoff configuration
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.backoff.maxAttempts',
      label: $t('page.southward.channel.connectPolicy.backoff.maxAttempts'),
      help: $t('page.southward.channel.connectPolicy.backoff.maxAttemptsHelp'),
      controlClass: 'w-full',
      // 0 = no retry, empty = unlimited retries
      componentProps: { min: 0, precision: 0 },
    },
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.backoff.initialIntervalMs',
      label: $t('page.southward.channel.connectPolicy.backoff.initialInterval'),
      help: $t('ui.help.unitWithName', { unit: $t('ui.unit.milliseconds') }),
      controlClass: 'w-full',
      componentProps: { min: 1 },
      rules: 'required',
      defaultValue: 1000,
    },
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.backoff.maxIntervalMs',
      label: $t('page.southward.channel.connectPolicy.backoff.maxInterval'),
      help: $t('ui.help.unitWithName', { unit: $t('ui.unit.milliseconds') }),
      controlClass: 'w-full',
      componentProps: { min: 1 },
      rules: 'required',
      defaultValue: 30_000,
    },
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.backoff.randomizationFactor',
      label: $t(
        'page.southward.channel.connectPolicy.backoff.randomizationFactor',
      ),
      controlClass: 'w-full',
      componentProps: { min: 0, max: 1, step: 0.01 },
      rules: 'required',
      defaultValue: 0.2,
    },
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.backoff.multiplier',
      label: $t('page.southward.channel.connectPolicy.backoff.multiplier'),
      controlClass: 'w-full',
      componentProps: { min: 1, step: 0.1 },
      rules: 'required',
      defaultValue: 2,
    },
    {
      component: 'InputNumber',
      fieldName: 'connectionPolicy.backoff.maxElapsedTimeMs',
      label: $t('page.southward.channel.connectPolicy.backoff.maxElapsedTime'),
      help: $t('ui.help.unitWithName', { unit: $t('ui.unit.milliseconds') }),
      controlClass: 'w-full',
      componentProps: { min: 0 },
    },
  ];
}

/** Log level options for channel log level form. */
const CHANNEL_LOG_LEVEL_OPTIONS = [
  { label: 'ERROR', value: 'ERROR' },
  { label: 'WARN', value: 'WARN' },
  { label: 'INFO', value: 'INFO' },
  { label: 'DEBUG', value: 'DEBUG' },
  { label: 'TRACE', value: 'TRACE' },
] as const;

/**
 * Options for channel log level form schema (TTL bounds).
 */
export interface ChannelLogLevelFormSchemaOptions {
  minSeconds: number;
  maxSeconds: number;
  defaultSeconds: number;
}

/**
 * Form schema for channel log level modal: level (Select) + TTL (InputNumber).
 * Used with useVbenForm for setting temporary channel log level override.
 */
export function useChannelLogLevelFormSchema(
  opts: ChannelLogLevelFormSchemaOptions,
): FormSchema[] {
  const { minSeconds, maxSeconds, defaultSeconds } = opts;
  return [
    {
      component: 'Select',
      componentProps: {
        options: [...CHANNEL_LOG_LEVEL_OPTIONS],
        placeholder: $t('ui.placeholder.selectWithName', {
          name: $t('page.southward.channel.logLevelModal.levelLabel'),
        }),
      },
      fieldName: 'level',
      label: $t('page.southward.channel.logLevelModal.levelLabel'),
      rules: 'required',
      controlClass: 'w-full',
    },
    {
      component: 'InputNumber',
      fieldName: 'ttlSeconds',
      label: $t('page.southward.channel.logLevelModal.ttlSeconds'),
      help: $t('page.southward.channel.logLevelModal.ttlRange', {
        min: minSeconds,
        max: maxSeconds,
        def: defaultSeconds,
      }),
      controlClass: 'w-full',
      componentProps: {
        min: minSeconds,
        max: maxSeconds,
        step: 10,
      },
      rules: 'required',
      defaultValue: defaultSeconds,
    },
  ];
}
