import type { ActionInfo } from '@vben/types';

import type { ActionCreateRequest } from '../generated/action-create-request';
import type { ActionDetailView } from '../generated/action-detail-view';

type ValueType = ActionInfo['inputs'][number]['dataType'];

function valueType(code: number): ValueType {
  if (!Number.isInteger(code) || code < 0 || code > 14) {
    throw new RangeError('Invalid action parameter type');
  }
  return code as ValueType;
}

type ParameterEdit = Pick<
  ActionInfo['inputs'][number],
  'driverConfig' | 'key' | 'name' | 'required'
> & {
  dataType: number;
  defaultValue?: ActionInfo['inputs'][number]['defaultValue'];
  maxValue?: null | number;
  minValue?: null | number;
  transformDataType?: null | number;
  transformNegate?: boolean;
  transformOffset?: null | number;
  transformScale?: null | number;
};

export function actionCreateRequest(
  edit: Pick<ActionInfo, 'command' | 'deviceId' | 'name'> & {
    inputs: ParameterEdit[];
  },
): Exclude<ActionCreateRequest, unknown[]> {
  return {
    device_id: Number(edit.deviceId),
    name: edit.name,
    command: edit.command,
    inputs: edit.inputs.map((p) => ({
      name: p.name,
      key: p.key,
      required: p.required,
      data_type: valueType(p.dataType),
      default_value: p.defaultValue ?? null,
      max_value: p.maxValue ?? null,
      min_value: p.minValue ?? null,
      transform_data_type:
        typeof p.transformDataType === 'number'
          ? valueType(p.transformDataType)
          : null,
      transform_scale: p.transformScale ?? null,
      transform_offset: p.transformOffset ?? null,
      transform_negate: p.transformNegate ?? false,
      driver_config: p.driverConfig,
    })),
  };
}

/** Prepare the existing editable form and action-debug model from a typed management response. */
export function actionForm(record: ActionDetailView): ActionInfo {
  return {
    id: record.id,
    deviceId: record.device_id,
    name: record.name,
    command: record.command,
    inputs: record.inputs.map((p) => ({
      key: p.key,
      name: p.name,
      dataType: p.data_type,
      required: p.required,
      defaultValue: p.default_value,
      maxValue: p.max_value ?? undefined,
      minValue: p.min_value ?? undefined,
      transformDataType: p.transform_data_type ?? undefined,
      transformScale: p.transform_scale ?? undefined,
      transformOffset: p.transform_offset ?? undefined,
      transformNegate: p.transform_negate,
      driverConfig:
        p.driver_config as ActionInfo['inputs'][number]['driverConfig'],
    })),
  };
}
