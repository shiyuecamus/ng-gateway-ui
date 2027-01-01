import type { VbenFormSchema as FormSchema } from '@vben/common-ui';
import type { Nullable } from '@vben/types';

import type { CustomRenderType } from '@vben-core/shadcn-ui';

import type { UiText } from './types';

import { $t } from '@vben/locales';
import { get, isEqual } from '@vben/utils';

import { isNullOrUndefined, set } from '@vben-core/shared/utils';

import { z } from '#/adapter/form';

import { resolveUiText } from './types';

/** Keep only fields in the selected schema branches before writing configuration. */
export function projectActiveConfig(
  nodes: Node[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const projected: Record<string, unknown> = {};
  const visit = (items: Node[]) => {
    for (const node of items) {
      switch (node.kind) {
        case 'Field': {
          const active = isStructurallyActive(values, [], node.when);
          const value = get(values, node.path);
          if (active && value !== undefined) set(projected, node.path, value);
          break;
        }
        case 'Group': {
          visit(node.children);
          break;
        }
        case 'Union': {
          const selected = get(values, node.discriminator);
          const branch = node.mapping.find((item) =>
            isEqual(item.case_value, selected),
          );
          if (branch) {
            set(projected, node.discriminator, selected);
            visit(branch.children);
          }
          break;
        }
      }
    }
  };
  visit(nodes);
  return projected;
}

export interface DynamicSchemas {
  channel: Node[];
  device: Node[];
  point: Node[];
  action: Node[];
  control_restriction?: 'points_only' | 'read_only';
}

export type Node = FieldNode | GroupNode | UnionNode;

type Discriminator = { equals: unknown; field: string };

/** Every ancestor branch and structural condition must hold before mounting or submission. */
function isStructurallyActive(
  values: Record<string, unknown>,
  discriminators: readonly Discriminator[],
  when?: null | readonly When[],
): boolean {
  return (
    discriminators.every(({ field, equals }) =>
      isEqual(get(values, field), equals),
    ) &&
    (when ?? []).every((condition) => {
      if (condition.effect !== 'If' && condition.effect !== 'IfNot')
        return true;
      const matched = evalOperator(
        condition.operator,
        get(values, condition.target),
        condition.value,
      );
      return condition.effect === 'If' ? matched : !matched;
    })
  );
}

export interface FieldNode {
  kind: 'Field';
  path: string;
  label: UiText;
  data_type: UiDataType;
  default_value?: unknown;
  order?: Nullable<number>;
  ui?: UiProps;
  rules?: Rules;
  when?: When[];
}

export interface GroupNode {
  kind: 'Group';
  id: string;
  label: UiText;
  description?: Nullable<UiText>;
  collapsible: boolean;
  order?: Nullable<number>;
  children: Node[];
}

export interface UnionNode {
  kind: 'Union';
  order?: Nullable<number>;
  discriminator: string;
  mapping: UnionCase[];
}

export interface UnionCase {
  case_value: boolean | number | string;
  children: Node[];
}

export type UiDataType =
  | { items: EnumItem[]; kind: 'Enum' }
  | { kind: 'Any' }
  | { kind: 'Boolean' }
  | { kind: 'Float' }
  | { kind: 'Integer' }
  | { kind: 'String' };

export interface EnumItem {
  key: boolean | number | string;
  label: UiText;
}

export interface UiProps {
  placeholder?: Nullable<UiText>;
  help?: Nullable<UiText>;
  prefix?: Nullable<string>;
  suffix?: Nullable<string>;
  col_span?: Nullable<number>;
  read_only?: Nullable<boolean>;
  disabled?: Nullable<boolean>;
}

export type RuleValue<T> = T | { message?: UiText; value: T };

interface ParameterVariant {
  key: number;
  data_types: number[];
  role:
    | { index: string; kind: 'confirmation' }
    | { index: string; kind: 'output'; procedure: string }
    | { kind: 'literal' | 'value' };
}
export interface Rules {
  canonical_text?: UiText;
  channel_profile?: {
    cases: [
      unknown,
      { choices: unknown[] } | { intervals: [number, number][] },
    ][];
    field: string;
    message: UiText;
  };
  parameter_variants?: ParameterVariant[];
  point_variants?: { access_mode: number; data_types: number[]; key: number }[];
  scaled_maximum?: { field: string; multiplier: number };
  unit_limit?: { bytes: number };
  required?: Nullable<RuleValue<boolean>>;
  min?: Nullable<RuleValue<number>>;
  max?: Nullable<RuleValue<number>>;
  min_length?: Nullable<RuleValue<number>>;
  max_length?: Nullable<RuleValue<number>>;
  min_items?: Nullable<RuleValue<number>>;
  max_items?: Nullable<RuleValue<number>>;
  pattern?: Nullable<RuleValue<string>>;
}

export interface When {
  target: string;
  operator:
    | 'Between'
    | 'Contains'
    | 'Eq'
    | 'Gt'
    | 'Gte'
    | 'In'
    | 'Lt'
    | 'Lte'
    | 'Neq'
    | 'NotBetween'
    | 'NotIn'
    | 'NotNull'
    | 'Prefix'
    | 'Regex'
    | 'Suffix';
  value?: unknown;
  effect:
    | 'Disable'
    | 'Enable'
    | 'If'
    | 'IfNot'
    | 'Invisible'
    | 'Optional'
    | 'Require'
    | 'Visible';
}

function getNodeOrder(node: Node): number {
  return isNullOrUndefined(node.order) ? 0 : Number(node.order);
}

/**
 * Sort nodes by `order` recursively.
 *
 * Note: API payloads may omit arrays (e.g. `children`) in edge cases. This
 * function is deliberately defensive to avoid UI crashes.
 */
export function sortNodes(nodes?: Node[] | null): Node[] {
  const list = Array.isArray(nodes) ? nodes : [];
  return list
    .map((n) => sortNode(n))
    .toSorted((a, b) => getNodeOrder(a) - getNodeOrder(b));
}

function sortNode(node: Node): Node {
  switch (node.kind) {
    case 'Field': {
      return node;
    }
    case 'Group': {
      return {
        ...node,
        children: sortNodes(node.children),
      };
    }
    case 'Union': {
      const mapping = Array.isArray(node.mapping) ? node.mapping : [];
      return {
        ...node,
        mapping: mapping.map((m) => ({
          ...m,
          children: sortNodes(m?.children),
        })),
      };
    }
  }
}

export function sortDynamicSchemas(schemas: DynamicSchemas): DynamicSchemas {
  return {
    ...schemas,
    channel: sortNodes(schemas.channel),
    device: sortNodes(schemas.device),
    point: sortNodes(schemas.point),
    action: sortNodes(schemas.action),
  };
}

/** Bind base form values before resolving dependent driver configuration. */
export function valueFields(
  nodes: Node[],
  base: {
    access_mode?: unknown;
    data_type?: unknown;
    param_data_type?: unknown;
  },
): Node[] {
  const visible = new Map<string, Set<unknown>>();
  for (const node of nodes) {
    if (node.kind !== 'Field') continue;
    if (node.rules?.parameter_variants) {
      const keys = node.rules.parameter_variants
        .filter(
          (option) =>
            typeof base.param_data_type === 'number' &&
            option.data_types.includes(base.param_data_type),
        )
        .map((option) => option.key);
      visible.set(node.path, new Set(keys));
      continue;
    }
    if (!node.rules?.point_variants) continue;
    const keys = node.rules.point_variants
      .filter(
        (option) =>
          option.access_mode === base.access_mode &&
          typeof base.data_type === 'number' &&
          option.data_types.includes(base.data_type),
      )
      .map((option) => option.key);
    visible.set(node.path, new Set(keys));
  }
  const result: Node[] = [];
  for (const node of nodes) {
    switch (node.kind) {
      case 'Field': {
        const external = (rule: When) =>
          ['access_mode', 'data_type', 'param_data_type'].includes(rule.target);
        const policy = node.when?.filter((rule) => external(rule));
        if (!isStructurallyActive(base, [], policy)) continue;
        const when = node.when
          ?.filter((rule) => !external(rule))
          .map((rule) => {
            const keys = visible.get(rule.target);
            if (!keys || rule.operator !== 'In' || !Array.isArray(rule.value))
              return rule;
            return {
              ...rule,
              value: rule.value.filter((key) => keys.has(key)),
            };
          });
        const keys = visible.get(node.path);
        const data_type =
          node.data_type.kind === 'Enum' && keys
            ? {
                ...node.data_type,
                items: node.data_type.items.filter((item) =>
                  keys.has(item.key),
                ),
              }
            : node.data_type;
        const field = { ...node, data_type, when };
        if (keys && !keys.has(node.default_value)) delete field.default_value;
        result.push(field);
        break;
      }
      case 'Group': {
        result.push({ ...node, children: valueFields(node.children, base) });
        break;
      }
      case 'Union': {
        result.push({
          ...node,
          mapping: node.mapping.map((branch) => ({
            ...branch,
            children: valueFields(branch.children, base),
          })),
        });
        break;
      }
    }
  }
  return result;
}

/**
 * A command selector can acquire its first legal default only after the user
 * chooses a wire type. Keep an explicit compatible choice and never fill an
 * omitted value on an existing parameter.
 */
export function parameterSelectorChanges(
  active: Node[],
  values: Record<string, unknown>,
  creating: boolean,
): Map<string, unknown> {
  const changes = new Map<string, unknown>();
  for (const node of active) {
    if (
      node.kind !== 'Field' ||
      !node.rules?.parameter_variants ||
      node.data_type.kind !== 'Enum'
    )
      continue;
    const selected = get(values, node.path);
    if (node.data_type.items.some(({ key }) => key === selected)) continue;
    const next = creating ? node.default_value : undefined;
    if (next !== selected) changes.set(node.path, next);
  }
  return changes;
}

/** Check the full action before saving, including nonadjacent parameters. */
export function validActionParameters(
  nodes: Node[],
  parameters: readonly {
    dataType: number;
    defaultValue?: unknown;
    driverConfig: Record<string, unknown>;
    required: boolean;
    transformNegate?: boolean;
    transformOffset?: number;
    transformScale?: number;
  }[],
): boolean {
  for (const node of nodes) {
    if (node.kind !== 'Field' || !node.rules?.parameter_variants) continue;
    const addresses = new Set<string>();
    let mode: string | undefined;
    for (const parameter of parameters) {
      const { driverConfig: config } = parameter;
      const variant = node.rules.parameter_variants.find(
        (item) => item.key === config[node.path],
      );
      if (!variant?.data_types.includes(parameter.dataType)) return false;
      const role = variant.role;
      switch (role.kind) {
        case 'confirmation': {
          if (
            parameters.length !== 1 ||
            !parameter.required ||
            !isNullOrUndefined(parameter.defaultValue) ||
            config[role.index] !== 0
          )
            return false;
          break;
        }
        case 'literal': {
          if (
            parameter.transformNegate ||
            !isNullOrUndefined(parameter.transformScale) ||
            !isNullOrUndefined(parameter.transformOffset)
          )
            return false;
          break;
        }
        case 'output': {
          const index = config[role.index];
          const procedure = config[role.procedure];
          if (
            typeof index !== 'number' ||
            !Number.isInteger(index) ||
            typeof procedure !== 'string' ||
            (mode !== undefined && procedure !== mode)
          )
            return false;
          const address = `${String(variant.key)}/${String(index)}`;
          if (addresses.has(address)) return false;
          addresses.add(address);
          mode = procedure;
          break;
        }
        case 'value': {
          break;
        }
      }
    }
  }
  return true;
}

/** Apply defaults only to new configurations. Edits start with the exact persisted fields. */
export function configurationForm(nodes: Node[], creating: boolean) {
  const schema = nodes.flatMap((node) => mapNode(node));
  const defaults: Record<string, unknown> = {};
  for (const item of schema) {
    if (!creating) {
      delete item.defaultValue;
    } else if (item.defaultValue !== undefined) {
      set(defaults, item.fieldName, item.defaultValue);
    }
  }
  return { schema, defaults };
}

function mapNode(
  node: Node,
  discriminators: readonly Discriminator[] = [],
): FormSchema[] {
  switch (node.kind) {
    case 'Field': {
      return [mapField(node, discriminators)];
    }
    case 'Group': {
      const divider: FormSchema = {
        component: 'Divider',
        fieldName: `__divider__${node.id}`,
        hideLabel: true,
        renderComponentContent() {
          return {
            default: () => resolveUiText(node.label),
          };
        },
        formItemClass: `col-span-2`,
      };

      // Best-effort: make group divider follow discriminator / the first field's conditions
      // to avoid "empty divider" artifacts for unions and conditional groups.
      const controller =
        node.children && node.children.length > 0
          ? node.children[0]
          : undefined;
      const controllerWhen =
        controller && controller.kind === 'Field' ? controller.when : undefined;
      const dividerDeps = buildDependencies(controllerWhen, discriminators);
      if (dividerDeps) divider.dependencies = dividerDeps;

      const children = node.children.flatMap((n) => mapNode(n, discriminators));
      return [divider, ...children];
    }
    case 'Union': {
      const acc: FormSchema[] = [];
      for (const c of node.mapping) {
        const nextDiscriminator = {
          field: node.discriminator,
          equals: c.case_value,
        };
        acc.push(
          ...c.children.flatMap((n) =>
            mapNode(n, [...discriminators, nextDiscriminator]),
          ),
        );
      }
      return acc;
    }
  }
}

function buildDependencies(
  when?: null | When[],
  discriminators: readonly Discriminator[] = [],
):
  | undefined
  | {
      if?: (values: Record<string, unknown>) => boolean;
      show?: (values: Record<string, unknown>) => boolean;
      triggerFields: string[];
    } {
  if ((!when || when.length === 0) && discriminators.length === 0)
    return undefined;

  const targets = new Set<string>();
  for (const discriminator of discriminators) targets.add(discriminator.field);
  for (const w of when || []) targets.add(w.target);

  const computeIf = (values: Record<string, unknown>): boolean =>
    isStructurallyActive(values, discriminators, when);

  const computeShow = (values: Record<string, unknown>): boolean => {
    let show = true;
    if (when) {
      for (const w of when) {
        const val = get(values, w.target);
        if (!evalOperator(w.operator, val, w.value)) continue;
        if (w.effect === 'Invisible') show = false;
        if (w.effect === 'Visible') show = true;
      }
    }
    return show;
  };

  return {
    triggerFields: [...targets],
    // For layout nodes (divider), "rendered" should also respect `Visible/Invisible`.
    if: (values) => computeIf(values) && computeShow(values),
    show: (values) => computeShow(values),
  };
}

function mapField(
  node: FieldNode,
  discriminators: readonly Discriminator[] = [],
): FormSchema {
  const component = COMPONENT_BY_KIND[node.data_type.kind];
  const colSpan = node.ui?.col_span ?? 2;
  const controlClass = component === 'Switch' ? '' : 'w-full';
  const base: FormSchema = {
    component,
    fieldName: node.path,
    label: resolveUiText(node.label),
    defaultValue: node.default_value ?? undefined,
    formItemClass: colSpan === 1 ? 'col-span-2 md:col-span-1' : 'col-span-2',
    controlClass,
  };

  const props: Record<string, unknown> = {};
  const ui = node.ui;
  if (ui?.placeholder) props.placeholder = resolveUiText(ui.placeholder);
  if (ui?.prefix) props.prefix = ui.prefix;
  if (ui?.suffix) props.suffix = ui.suffix;
  if (!isNullOrUndefined(ui?.read_only)) props.readonly = ui.read_only;
  if (!isNullOrUndefined(ui?.disabled)) props.disabled = ui.disabled;
  if (!isNullOrUndefined(ui?.help))
    base.help = resolveUiText(ui.help) as CustomRenderType;
  if (node.data_type.kind === 'Integer' || node.data_type.kind === 'Float') {
    const min = extractRuleValue(node.rules?.min).value;
    const max = extractRuleValue(node.rules?.max).value;
    if (min !== undefined) props.min = min;
    if (max !== undefined) props.max = max;
  }
  // Do not truncate text in the DOM before field validation.
  if (node.data_type.kind === 'Enum') {
    props.options = node.data_type.items.map((item) => ({
      label: resolveUiText(item.label),
      value: item.key,
    }));
    props.allowClear = true;
  }
  if (node.data_type.kind === 'Any') {
    Object.assign(props, {
      mode: 'text',
      stringified: false,
      mainMenuBar: false,
      navigationBar: false,
      statusBar: false,
    });
  }
  if (Object.keys(props).length > 0) base.componentProps = props;
  base.rules = buildRuleForNode(node);

  if (
    (node.when && node.when.length > 0) ||
    discriminators.length > 0 ||
    node.rules?.scaled_maximum ||
    node.rules?.channel_profile
  ) {
    const dep: NonNullable<FormSchema['dependencies']> = { triggerFields: [] };
    base.dependencies = dep;
    const targets = new Set<string>();
    for (const discriminator of discriminators)
      targets.add(discriminator.field);
    for (const w of node.when || []) targets.add(w.target);
    if (node.rules?.scaled_maximum)
      targets.add(node.rules.scaled_maximum.field);
    if (node.rules?.channel_profile)
      targets.add(node.rules.channel_profile.field);
    dep.triggerFields = [...targets];
    const computeIf = (values: Record<string, unknown>) =>
      isStructurallyActive(values, discriminators, node.when);

    const computeShow = (values: Record<string, unknown>) => {
      let show = true;
      if (node.when) {
        for (const w of node.when) {
          const val = get(values, w.target);
          if (!evalOperator(w.operator, val, w.value)) continue;
          if (w.effect === 'Invisible') show = false;
          if (w.effect === 'Visible') show = true;
        }
      }
      return show;
    };

    // `if`: controls whether the component is mounted (removes DOM when false).
    // This is primarily used for union discriminator gating and explicit `If/IfNot` effects.
    dep.if = (values: Record<string, unknown>) => computeIf(values);

    // `show`: controls CSS visibility (keeps DOM).
    dep.show = (values: Record<string, unknown>) => computeShow(values);

    dep.rules = (values: Record<string, unknown>) => {
      let required = !!extractRuleValue<boolean>(node.rules?.required).value;
      if (node.when) {
        for (const w of node.when) {
          const val = get(values, w.target);
          if (evalOperator(w.operator, val, w.value)) {
            if (w.effect === 'Require') required = true;
            if (w.effect === 'Optional') required = false;
          }
        }
      }
      return buildRuleForNode(node, required, values);
    };
    dep.disabled = (values: Record<string, unknown>) => {
      let disabled = !!node.ui?.disabled;
      if (node.when) {
        for (const w of node.when) {
          const val = get(values, w.target);
          if (evalOperator(w.operator, val, w.value)) {
            if (w.effect === 'Disable') disabled = true;
            if (w.effect === 'Enable') disabled = false;
          }
        }
      }
      return disabled;
    };
  }

  return base;
}

const COMPONENT_BY_KIND: Record<UiDataType['kind'], FormSchema['component']> = {
  Any: 'JsonEditor',
  Boolean: 'Switch',
  Enum: 'Select',
  Float: 'InputNumber',
  Integer: 'InputNumber',
  String: 'Input',
};

function evalOperator(
  op: When['operator'],
  left: unknown,
  right: unknown,
): boolean {
  switch (op) {
    case 'Between': {
      return (
        Array.isArray(right) &&
        right.length >= 2 &&
        Number(left) >= Number(right[0]) &&
        Number(left) <= Number(right[1])
      );
    }
    case 'Contains': {
      if (Array.isArray(left)) return left.includes(right);
      if (typeof left === 'string') return left.includes(String(right));
      return false;
    }
    case 'Eq': {
      return left === right;
    }
    case 'Gt': {
      return Number(left) > Number(right);
    }
    case 'Gte': {
      return Number(left) >= Number(right);
    }
    case 'Lt': {
      return Number(left) < Number(right);
    }
    case 'Lte': {
      return Number(left) <= Number(right);
    }
    case 'Neq': {
      return left !== right;
    }
    case 'NotBetween': {
      return (
        Array.isArray(right) &&
        right.length >= 2 &&
        (Number(left) < Number(right[0]) || Number(left) > Number(right[1]))
      );
    }
    case 'NotIn': {
      return Array.isArray(right) && !right.includes(left);
    }
    case 'NotNull': {
      return left !== null && left !== undefined;
    }
    case 'Prefix': {
      return typeof left === 'string' && String(left).startsWith(String(right));
    }
    case 'Regex': {
      try {
        const re = new RegExp(String(right));
        return re.test(String(left));
      } catch {
        return false;
      }
    }
    case 'In': {
      return Array.isArray(right) && right.includes(left);
    }
    case 'Suffix': {
      return typeof left === 'string' && String(left).endsWith(String(right));
    }
  }
}

function extractRuleValue<T extends boolean | number | string>(
  rule?: null | RuleValue<T>,
): { message?: string; value: T | undefined } {
  if (isNullOrUndefined(rule)) return { value: undefined };
  if (typeof rule === 'object') {
    return {
      value: rule.value,
      message: rule.message ? String(resolveUiText(rule.message)) : undefined,
    };
  }
  return { value: rule };
}

function buildRuleForNode(
  node: FieldNode,
  requiredOverride?: boolean,
  values?: Record<string, unknown>,
) {
  const rule = extractRuleValue(node.rules?.required);
  const required = requiredOverride ?? rule.value ?? false;
  let message = rule.message;
  if (node.rules?.parameter_variants) {
    message = $t('page.southward.action.invalidParameter');
  } else if (node.rules?.point_variants) {
    message = $t('page.southward.point.invalidRepresentation');
  }
  const schema = validation(
    node.data_type,
    node.rules,
    required,
    message,
    values,
  );
  const profile = node.rules?.channel_profile;
  if (profile && values) {
    const selector = get(values, profile.field);
    const selected = profile.cases.find(([key]) => key === selector)?.[1];
    const qualified = schema.refine(
      (value) => {
        if (!selected) return false;
        if ('choices' in selected) return selected.choices.includes(value);
        return (
          typeof value === 'number' &&
          Number.isSafeInteger(value) &&
          selected.intervals.some(
            ([low, high]) => value >= low && value <= high,
          )
        );
      },
      { message: resolveUiText(profile.message) },
    );
    return required ? qualified : qualified.nullable().optional();
  }
  return required ? schema : schema.nullable().optional();
}

function validation(
  dataType: UiDataType,
  rules: Rules | undefined,
  required: boolean,
  message?: string,
  values?: Record<string, unknown>,
) {
  switch (dataType.kind) {
    case 'Any': {
      return z
        .unknown()
        .refine(
          (value) => !required || (value !== null && value !== undefined),
          { message },
        );
    }
    case 'Boolean': {
      return z.boolean();
    }
    case 'Enum': {
      const allowed = new Set(dataType.items.map((item) => item.key));
      return z
        .union([z.string(), z.number(), z.boolean()])
        .refine((value) => allowed.has(value), { message });
    }
    case 'Float':
    case 'Integer': {
      const min = extractRuleValue(rules?.min);
      const max = extractRuleValue(rules?.max);
      let number = z.number().finite();
      if (dataType.kind === 'Integer') number = number.int();
      if (min.value !== undefined)
        number = number.min(min.value, { message: min.message });
      if (max.value !== undefined)
        number = number.max(max.value, { message: max.message });
      const bound = rules?.scaled_maximum;
      if (bound && values) {
        const width = get(values, bound.field);
        const ceiling =
          typeof width === 'number' ? width * bound.multiplier : Number.NaN;
        if (!Number.isSafeInteger(ceiling)) return z.never();
        number = number.max(ceiling, {
          message: $t('page.southward.point.exceedsWidth', { max: ceiling }),
        });
      }
      return number;
    }
    case 'String': {
      const min = extractRuleValue(rules?.min_length);
      const max = extractRuleValue(rules?.max_length);
      const pattern = extractRuleValue(rules?.pattern);
      let text = z.string();
      if (min.value !== undefined || required)
        text = text.min(Math.max(min.value ?? 0, required ? 1 : 0), {
          message: min.message ?? message,
        });
      if (max.value !== undefined)
        text = text.max(max.value, { message: max.message });
      if (pattern.value !== undefined) {
        try {
          text = text.regex(new RegExp(pattern.value), {
            message: pattern.message,
          });
        } catch {
          return z.never();
        }
      }
      const literal = rules?.canonical_text
        ? text.refine(
            (v) =>
              v.length > 0 && !/^\p{White_Space}|\p{White_Space}$/u.test(v),
            { message: resolveUiText(rules.canonical_text) },
          )
        : text;
      const unit = rules?.unit_limit;
      if (unit) {
        return literal.refine(
          (v) =>
            v.length > 0 &&
            !/^\p{White_Space}|\p{White_Space}$|\p{Cc}/u.test(v) &&
            new TextEncoder().encode(v).length <= unit.bytes,
          {
            message: $t('page.southward.point.invalidUnit', {
              bytes: unit.bytes,
            }),
          },
        );
      }
      return literal;
    }
  }
}
