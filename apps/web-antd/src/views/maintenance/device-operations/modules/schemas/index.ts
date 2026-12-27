import type { VbenFormSchema as FormSchema } from '@vben/common-ui';

import type { ActionInfo } from '#/api/core/action-configuration';
import type {
  ControlSubmitRequest,
  JsonValue,
} from '#/api/generated/control-submit-request';
import type { PointDetailView } from '#/api/generated/point-page-view';

import { z } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { DataType } from '@vben/types';

import { isCanonicalWideInteger } from './wide-integer';

type Signature = Extract<
  ActionInfo['target'],
  { kind: 'opcua_method' }
>['signature'];
type Argument = Signature['inputs'][number];
type Definitions = ReadonlyMap<string, Signature['types'][number]>;

function methodOperand(
  field: Argument,
  types: Definitions,
  maxLength = 0,
): Operand {
  return {
    key: field.name,
    name: field.name,
    type: field.data_type,
    required: !field.optional,
    rank: field.value_rank,
    dimensions: field.dimensions,
    method: true,
    typeId: field.type_id,
    maxLength,
    types,
  };
}

function layout(field: Operand) {
  return field.typeId ? field.types?.get(field.typeId)?.definition : undefined;
}

/** Names are display values. A member never supplies a form path or an object prototype. */
function methodFields(signature: Signature): Operand[] {
  const types = new Map(signature.types.map((item) => [item.type_id, item]));
  const defaults = new Map(
    signature.defaults.map((item) => [item.name, JSON.stringify(item.value)]),
  );
  let remaining = 128;
  function expand(
    arg: Argument,
    parent: string,
    depth: number,
    maximum = 0,
  ): Operand {
    const item = methodOperand(arg, types, maximum);
    if (parent) {
      item.name = `${parent} / ${arg.name}`;
    } else {
      item.serverDefault = defaults.get(arg.name);
    }
    const type = layout(item);
    if (
      type?.kind === 'structure' &&
      item.required &&
      item.rank === -1 &&
      depth < 12 &&
      type.fields.length > 0 &&
      type.fields.length <= remaining
    ) {
      remaining -= type.fields.length;
      item.members = type.fields.map((child) =>
        expand(child.field, item.name, depth + 1, child.max_string_length),
      );
    }
    return item;
  }
  return signature.inputs.map((input) => expand(input, '', 0));
}

function leaves(
  items: Operand[],
  prefix = 'argument',
): Array<[string, Operand]> {
  return items.flatMap((field, position): Array<[string, Operand]> => {
    const path = `${prefix}_${position}`;
    return field.members ? leaves(field.members, path) : [[path, field]];
  });
}

export interface Operand {
  typeId?: string;
  types?: Definitions;
  maxLength?: number;
  members?: Operand[];
  serverDefault?: string;
  key: string;
  name: string;
  type: null | number;
  required: boolean;
  initial?: JsonValue;
  rank: number;
  dimensions?: readonly number[];
  method: boolean;
  maximum?: number;
  minimum?: number;
}

export type IntentRequest = Omit<ControlSubmitRequest, 'idempotency_key'>;

export function actionOperands(info: ActionInfo): Operand[] {
  if (info.target.kind === 'opcua_method')
    return methodFields(info.target.signature);
  return info.inputs.map((arg) => ({
    key: arg.key,
    name: arg.name,
    type: arg.transformDataType ?? arg.dataType,
    required: arg.required,
    initial: arg.defaultValue ?? undefined,
    minimum: arg.minValue,
    maximum: arg.maxValue,
    rank: -1,
    method: false,
  }));
}

export function pointOperand(point: PointDetailView): Operand {
  return {
    key: point.key,
    name: point.name,
    type: point.transform_data_type ?? point.data_type,
    required: true,
    maximum: point.max_value ?? undefined,
    minimum: point.min_value ?? undefined,
    rank: -1,
    method: false,
  };
}

export function fieldName(position: number) {
  return `argument_${position}`;
}

const exact = new Set<number>([
  DataType.Int64,
  DataType.Int128,
  DataType.UInt64,
]);
const scalarNumber = new Set<number>([
  DataType.Float32,
  DataType.Float64,
  DataType.Int8,
  DataType.Int16,
  DataType.Int32,
  DataType.UInt8,
  DataType.UInt16,
  DataType.UInt32,
]);
const ranges = new Map<number, [number, number]>([
  [DataType.Int8, [-128, 127]],
  [DataType.Int16, [-32_768, 32_767]],
  [DataType.Int32, [-2_147_483_648, 2_147_483_647]],
  [DataType.UInt8, [0, 255]],
  [DataType.UInt16, [0, 65_535]],
  [DataType.UInt32, [0, 4_294_967_295]],
]);

function structured(operand: Operand) {
  return operand.rank !== -1 || operand.type === null;
}

export function initialValues(fields: Operand[]): Record<string, unknown> {
  const entries: [string, unknown][] = [['timeout_ms', 5000]];
  for (const [index, field] of fields.entries()) {
    if (field.initial === undefined) continue;
    entries.push([
      fieldName(index),
      field.type === DataType.Boolean ? String(field.initial) : field.initial,
    ]);
  }
  return Object.fromEntries(entries);
}

/** Field identity follows declaration order. Never use a driver key as a form path. */
export function operationSchema(fields: Operand[]): FormSchema[] {
  const result: FormSchema[] = [
    {
      component: 'InputNumber',
      fieldName: 'timeout_ms',
      label: $t('page.southward.action.timeoutMs'),
      componentProps: {
        min: 1,
        max: 4_294_967_295,
        step: 100,
        class: 'w-full',
      },
      rules: z.number().int().positive().max(4_294_967_295),
    },
  ];
  for (const [path, field] of leaves(fields)) {
    const code = field.type;
    const kind = layout(field);
    const help =
      field.serverDefault === undefined
        ? undefined
        : $t('page.deviceOperations.serverDefault', {
            value: field.serverDefault,
          });
    const props = {
      fieldName: path,
      label: field.name,
      help,
      rules: field.required ? 'required' : undefined,
    };
    if (structured(field)) {
      result.push({
        ...props,
        component: 'Textarea',
        componentProps: {
          autoSize: { minRows: 3, maxRows: 9 },
          placeholder: $t(
            `page.deviceOperations.${
              kind?.kind === 'structure' ? 'structureHint' : 'arrayHint'
            }`,
          ),
        },
      });
    } else if (kind?.kind === 'enumeration') {
      result.push({
        ...props,
        component: 'Select',
        componentProps: {
          allowClear: !field.required,
          showSearch: true,
          optionFilterProp: 'label',
          options: kind.literals.map((item) => ({
            value: item.value,
            label: `${item.name} · ${item.value}`,
          })),
        },
      });
    } else if (code === DataType.Boolean) {
      result.push({
        ...props,
        component: 'Select',
        componentProps: {
          allowClear: !field.required,
          options: [
            { value: 'true', label: 'true' },
            { value: 'false', label: 'false' },
          ],
        },
      });
    } else if (code !== null && exact.has(code)) {
      const integer = z
        .string()
        .refine(
          (value) => isCanonicalWideInteger(value, code),
          $t('page.deviceOperations.exactInteger'),
        );
      result.push({
        ...props,
        component: 'Input',
        componentProps: { maxlength: code === DataType.Int128 ? 40 : 20 },
        rules: field.required ? integer : integer.optional(),
      });
    } else if (
      code !== null &&
      (scalarNumber.has(code) || (!field.method && code === DataType.Timestamp))
    ) {
      const bounds = ranges.get(code);
      result.push({
        ...props,
        component: 'InputNumber',
        componentProps: {
          min: field.minimum ?? bounds?.[0],
          max: field.maximum ?? bounds?.[1],
          step: bounds || code === DataType.Timestamp ? 1 : 0.01,
          class: 'w-full',
        },
      });
    } else {
      const nullable =
        field.method && (code === DataType.Binary || code === DataType.String);
      let placeholder: string | undefined;
      if (nullable) placeholder = $t('page.deviceOperations.nullable');
      else if (code === DataType.Timestamp)
        placeholder = '2026-01-01T00:00:00.000Z';
      result.push({
        ...props,
        component: 'Input',
        componentProps: { placeholder },
        rules: field.required ? z.string() : z.string().optional(),
      });
    }
  }
  return result;
}

/** Reject unsafe numeric literals before JSON can silently round them on submission. */
function checkedJson(text: string): JsonValue {
  return JSON.parse(text, (_key, value: unknown) => {
    if (
      typeof value === 'number' &&
      (!Number.isFinite(value) ||
        (Number.isInteger(value) && !Number.isSafeInteger(value)))
    ) {
      throw new RangeError($t('page.deviceOperations.exactInteger'));
    }
    return value;
  }) as JsonValue;
}

/** Check matrix shape without allocating nested arrays or coercing wide integers. */
function validateShape(field: Operand, input: JsonValue) {
  const invalid = () =>
    new TypeError($t('page.deviceOperations.invalid', { name: field.name }));
  const shape = layout(field);
  let axes: number[] = [];
  let elements: JsonValue[];
  if (Array.isArray(input)) {
    axes = [input.length];
    elements = input;
  } else if (
    input !== null &&
    typeof input === 'object' &&
    !(
      shape?.kind === 'structure' &&
      (field.rank === -1 ||
        field.rank === -3 ||
        (field.rank === -2 &&
          !(Array.isArray(input.dimensions) && Array.isArray(input.values))))
    )
  ) {
    if (
      !Array.isArray(input.values) ||
      !Array.isArray(input.dimensions) ||
      Object.keys(input).length !== 2 ||
      input.dimensions.length < 2 ||
      input.dimensions.length > 16
    )
      throw invalid();
    let count = 1;
    elements = input.values;
    for (const extent of input.dimensions) {
      if (
        typeof extent !== 'number' ||
        !Number.isSafeInteger(extent) ||
        extent < 1 ||
        extent > elements.length / count
      )
        throw invalid();
      axes.push(extent);
      count *= extent;
    }
    if (count !== elements.length) throw invalid();
  } else {
    elements = [input];
  }
  if (
    (field.rank === -1 && axes.length > 0) ||
    (field.rank === -3 && axes.length > 1) ||
    (field.rank === 0 && axes.length === 0) ||
    (field.rank > 0 && axes.length !== field.rank) ||
    axes.some(
      (n, i) => !!field.dimensions?.[i] && n > Number(field.dimensions[i]),
    )
  )
    throw invalid();
  if (shape?.kind === 'structure' && field.types) {
    const members = new Map(
      shape.fields.map((member) => [member.field.name, member]),
    );
    for (const record of elements) {
      if (
        record === null ||
        typeof record !== 'object' ||
        Array.isArray(record) ||
        Object.keys(record).some((key) => !members.has(key))
      )
        throw invalid();
      for (const { field: member, max_string_length } of shape.fields) {
        if (!Object.hasOwn(record, member.name)) {
          if (member.optional) continue;
          throw invalid();
        }
        const value = record[member.name];
        if (value === undefined) throw invalid();
        const element = methodOperand(member, field.types, max_string_length);
        element.name = `${field.name} / ${member.name}`;
        validateShape(element, value);
      }
    }
    return;
  }
  const kind = field.type;
  if (kind === null) throw invalid();
  const range = ranges.get(kind);
  for (const value of elements) {
    if (
      shape?.kind === 'enumeration' &&
      !shape.literals.some((item) => item.value === value)
    )
      throw invalid();
    if (field.maxLength && typeof value === 'string') {
      const length =
        kind === DataType.Binary ? atob(value).length : [...value].length;
      if (length > field.maxLength) throw invalid();
    }
    if (exact.has(kind)) {
      if (!isCanonicalWideInteger(value, kind)) throw invalid();
    } else if (range) {
      if (
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < range[0] ||
        value > range[1]
      )
        throw invalid();
    } else if (kind === DataType.Boolean) {
      if (typeof value !== 'boolean') throw invalid();
    } else if (scalarNumber.has(kind)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid();
    } else if (kind === DataType.Timestamp) {
      if (typeof value !== 'string') throw invalid();
    } else if (value !== null && typeof value !== 'string') throw invalid();
  }
}

function decode(field: Operand, raw: unknown): JsonValue {
  const invalid = () =>
    new TypeError($t('page.deviceOperations.invalid', { name: field.name }));
  if (structured(field)) {
    if (typeof raw !== 'string') throw invalid();
    let input: JsonValue;
    try {
      input = checkedJson(raw);
    } catch {
      throw invalid();
    }
    validateShape(field, input);
    return input;
  }
  if (field.type === DataType.Boolean) {
    if (raw === true || raw === 'true') return true;
    if (raw === false || raw === 'false') return false;
    throw invalid();
  }
  if (field.type !== null && exact.has(field.type)) {
    if (!isCanonicalWideInteger(raw, field.type)) throw invalid();
    return String(raw);
  }
  if (
    field.type !== null &&
    (scalarNumber.has(field.type) ||
      (!field.method && field.type === DataType.Timestamp))
  ) {
    const bounds = ranges.get(field.type);
    if (
      typeof raw !== 'number' ||
      !Number.isFinite(raw) ||
      ((bounds || field.type === DataType.Timestamp) &&
        !Number.isSafeInteger(raw)) ||
      (bounds && (raw < bounds[0] || raw > bounds[1])) ||
      (field.minimum !== undefined && raw < field.minimum) ||
      (field.maximum !== undefined && raw > field.maximum)
    )
      throw invalid();
    return raw;
  }
  if (typeof raw !== 'string') throw invalid();
  if (
    field.method &&
    (field.type === DataType.String || field.type === DataType.Binary)
  ) {
    let value: JsonValue;
    try {
      value = checkedJson(raw);
    } catch {
      throw invalid();
    }
    if (value !== null && typeof value !== 'string') throw invalid();
    return value;
  }
  return raw;
}

function read(
  field: Operand,
  path: string,
  values: Record<string, unknown>,
): JsonValue | undefined {
  if (field.members) {
    const members: Array<[string, JsonValue]> = [];
    for (const [index, child] of field.members.entries()) {
      const value = read(child, `${path}_${index}`, values);
      if (value !== undefined) members.push([child.key, value]);
    }
    return Object.fromEntries(members);
  }
  const supplied = values[path];
  if (supplied === undefined || supplied === null) {
    if (field.required)
      throw new TypeError(
        $t('page.deviceOperations.required', { name: field.name }),
      );
    return;
  }
  const typed = decode(field, supplied);
  if (!structured(field) && field.method) validateShape(field, typed);
  return typed;
}

export function operandsInput(
  fields: Operand[],
  values: Record<string, unknown>,
  point: boolean,
): ControlSubmitRequest['input'] {
  const entries: Array<[string, JsonValue]> = [];
  let omitted = false;
  for (const [position, field] of fields.entries()) {
    const typed = read(field, fieldName(position), values);
    if (typed === undefined) {
      omitted = true;
      continue;
    }
    if (field.method && omitted)
      throw new TypeError($t('page.deviceOperations.trailing'));
    entries.push([field.key, typed]);
  }
  if (new Set(entries.map(([key]) => key)).size !== entries.length)
    throw new TypeError($t('page.deviceOperations.duplicate'));
  if (point) {
    const [item] = entries;
    if (!item || entries.length !== 1)
      throw new TypeError($t('page.deviceOperations.oneValue'));
    return item[1];
  }
  return Object.fromEntries(entries);
}
