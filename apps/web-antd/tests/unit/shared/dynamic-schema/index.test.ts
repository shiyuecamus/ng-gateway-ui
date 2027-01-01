import type { Node, When } from '#/shared/dynamic-schema/index';

import { describe, expect, it } from 'vitest';

import {
  configurationForm,
  parameterSelectorChanges,
  projectActiveConfig,
  validActionParameters,
  valueFields,
} from '#/shared/dynamic-schema/index';

const field = (path: string, when?: When[]): Node => ({
  kind: 'Field',
  path,
  label: { kind: 'simple', value: path },
  data_type: { kind: 'String' },
  ...(when ? { when } : {}),
});

const engineering: Node[] = [
  field('kind'),
  field('configuration.objectReference'),
  {
    kind: 'Union',
    discriminator: 'kind',
    mapping: [
      {
        case_value: 'read',
        children: [field('configuration.functionalConstraint')],
      },
      {
        case_value: 'control',
        children: [
          field('configuration.expectedControlModel'),
          field('configuration.originIdentifierHex'),
          field('configuration.sboClass', [
            {
              target: 'configuration.expectedControlModel',
              operator: 'NotIn',
              value: [2, 4],
              effect: 'IfNot',
            },
          ]),
          field('configuration.terminationTimeoutMs', [
            {
              target: 'configuration.expectedControlModel',
              operator: 'NotIn',
              value: [3, 4],
              effect: 'IfNot',
            },
          ]),
        ],
      },
    ],
  },
];

const provision: Node[] = [
  field('connection.mode'),
  {
    kind: 'Union',
    discriminator: 'connection.mode',
    mapping: [
      {
        case_value: 'provision',
        children: [
          field('connection.provision_method'),
          field('connection.cert_path', [
            {
              target: 'connection.provision_method',
              operator: 'Eq',
              value: 'X509_CERTIFICATE',
              effect: 'If',
            },
          ]),
          {
            kind: 'Union',
            discriminator: 'connection.provision_method',
            mapping: [
              {
                case_value: 'X509_CERTIFICATE',
                children: [field('connection.private_key_path')],
              },
            ],
          },
        ],
      },
    ],
  },
];

function renderGate(nodes: Node[], path: string, values: Record<string, any>) {
  const gate = configurationForm(nodes, true).schema.find(
    (schema) => schema.fieldName === path,
  )?.dependencies?.if;
  if (typeof gate !== 'function')
    throw new Error('Missing structural gate in fixture');
  return Reflect.apply(gate, undefined, [values]);
}

describe('declared structural conditions', () => {
  it('does not mount or submit X.509 material for access-token provisioning', () => {
    const values = {
      connection: {
        mode: 'provision',
        provision_method: 'ACCESS_TOKEN',
        cert_path: 'old.pem',
      },
    };
    expect(renderGate(provision, 'connection.cert_path', values)).toBe(false);
    expect(projectActiveConfig(provision, values)).toEqual({
      connection: { mode: 'provision', provision_method: 'ACCESS_TOKEN' },
    });
  });

  it('cannot reactivate an inactive parent branch and keeps every nested discriminator', () => {
    const values = {
      connection: {
        mode: 'token',
        provision_method: 'X509_CERTIFICATE',
        cert_path: 'old.pem',
        private_key_path: 'old.key',
      },
    };
    expect(renderGate(provision, 'connection.cert_path', values)).toBe(false);
    expect(renderGate(provision, 'connection.private_key_path', values)).toBe(
      false,
    );
    expect(projectActiveConfig(provision, values)).toEqual({
      connection: { mode: 'token' },
    });
    values.connection.mode = 'provision';
    expect(renderGate(provision, 'connection.cert_path', values)).toBe(true);
    expect(renderGate(provision, 'connection.private_key_path', values)).toBe(
      true,
    );
    expect(projectActiveConfig(provision, values)).toEqual(values);
  });

  it('conjoins positive/negative gates but preserves values hidden only by CSS', () => {
    const nodes: Node[] = [
      field('material', [
        { target: 'enabled', operator: 'Eq', value: true, effect: 'If' },
        { target: 'denied', operator: 'Eq', value: true, effect: 'IfNot' },
      ]),
      field('retained', [
        { target: 'hide', operator: 'Eq', value: true, effect: 'Invisible' },
      ]),
    ];
    const values = {
      enabled: false,
      denied: false,
      hide: true,
      material: 'private',
      retained: 0,
    };
    expect(renderGate(nodes, 'material', values)).toBe(false);
    expect(renderGate(nodes, 'retained', values)).toBe(true);
    expect(projectActiveConfig(nodes, values)).toEqual({ retained: 0 });
    values.enabled = true;
    values.denied = true;
    expect(renderGate(nodes, 'material', values)).toBe(false);
  });
});

describe('driver engineering submission', () => {
  it('keeps narrow fields readable without changing metadata values or help semantics', () => {
    const timer: Node = {
      ...field('t1Ms'),
      kind: 'Field',
      path: 't1Ms',
      label: { kind: 'simple', value: 't1' },
      data_type: { kind: 'Integer' },
      default_value: 15_000,
      ui: {
        col_span: 1,
        help: { kind: 'simple', value: 'I/U confirmation timeout' },
      },
    };
    const schemas = configurationForm([timer, field('host')], true).schema;
    expect(schemas[0]).toMatchObject({
      fieldName: 't1Ms',
      defaultValue: 15_000,
      formItemClass: 'col-span-2 md:col-span-1',
      help: 'I/U confirmation timeout',
    });
    expect(schemas[1]?.formItemClass).toBe('col-span-2');
    expect(projectActiveConfig([timer], { t1Ms: 15_000 })).toEqual({
      t1Ms: 15_000,
    });
  });
  it('removes values from inactive point purposes and control models', () => {
    const edited = {
      kind: 'control',
      configuration: {
        objectReference: 'IED/GGIO1.SPCSO1',
        functionalConstraint: 'ST',
        expectedControlModel: 1,
        originIdentifierHex: '6e67',
        sboClass: 'operateOnce',
        terminationTimeoutMs: 5000,
      },
    };
    expect(projectActiveConfig(engineering, edited)).toEqual({
      kind: 'control',
      configuration: {
        objectReference: 'IED/GGIO1.SPCSO1',
        expectedControlModel: 1,
        originIdentifierHex: '6e67',
      },
    });
    edited.configuration.expectedControlModel = 4;
    expect(projectActiveConfig(engineering, edited)).toEqual({
      kind: 'control',
      configuration: {
        objectReference: 'IED/GGIO1.SPCSO1',
        expectedControlModel: 4,
        originIdentifierHex: '6e67',
        sboClass: 'operateOnce',
        terminationTimeoutMs: 5000,
      },
    });
    edited.kind = 'read';
    expect(projectActiveConfig(engineering, edited)).toEqual({
      kind: 'read',
      configuration: {
        objectReference: 'IED/GGIO1.SPCSO1',
        functionalConstraint: 'ST',
      },
    });
  });
});

describe('exact text input preservation', () => {
  it('rejects the full oversized input instead of admitting a different cropped prefix', () => {
    const endpoint: Node = {
      kind: 'Field',
      path: 'connection.host',
      label: { kind: 'simple', value: 'Endpoint' },
      data_type: { kind: 'String' },
      rules: { required: true, max_length: 8 },
    };
    const [mapped] = configurationForm([endpoint], true).schema;
    const attempted = 'relay-a.x';
    const cropped = attempted.slice(0, 8);
    const validator = mapped?.rules as {
      safeParse: (value: string) => { success: boolean };
    };
    expect(mapped?.componentProps ?? {}).not.toHaveProperty('maxLength');
    expect(
      projectActiveConfig([endpoint], { connection: { host: attempted } }),
    ).toEqual({
      connection: { host: attempted },
    });
    expect(validator.safeParse(attempted).success).toBe(false);
    expect(validator.safeParse(cropped).success).toBe(true);
  });
});

describe('driver configuration lifecycle', () => {
  it('rechecks the original disjoint selector ranges after changing frames', () => {
    const pc: Node = {
      kind: 'Field',
      label: { kind: 'simple', value: 'PC' },
      path: 'route.pc',
      data_type: { kind: 'Integer' },
      rules: {
        required: true,
        channel_profile: {
          field: 'frame',
          cases: [
            [
              '1e',
              {
                intervals: [
                  [1, 64],
                  [255, 255],
                ],
              },
            ],
            ['3e', { intervals: [[0, 255]] }],
          ],
          message: { kind: 'simple', value: 'Route unavailable' },
        },
      },
    };
    const dep = configurationForm([pc], false).schema[0]?.dependencies as {
      rules: (data: { frame: string }) => {
        safeParse: (n: number) => { success: boolean };
      };
    };
    const accepts = (frame: string) =>
      [0, 1, 64, 65, 255, 256].map(
        (value) => dep.rules({ frame }).safeParse(value).success,
      );
    expect(accepts('1e')).toEqual([false, true, true, false, true, false]);
    expect(accepts('3e')).toEqual([true, true, true, true, true, false]);
    expect(accepts('missing')).not.toContain(true);
  });

  it('preserves missing, explicit zero and stale hidden field semantics', () => {
    const nodes: Node[] = [
      field('group'),
      {
        ...field('count'),
        kind: 'Field',
        path: 'count',
        label: { kind: 'simple', value: 'Count' },
        data_type: { kind: 'Integer' },
        default_value: 1,
        when: [
          { target: 'access_mode', operator: 'Eq', value: 1, effect: 'If' },
          { target: 'group', operator: 'Eq', value: 10, effect: 'If' },
        ],
      },
    ];
    const edit = configurationForm(
      valueFields(nodes, { access_mode: 1 }),
      false,
    );
    expect(edit.defaults).toEqual({});
    expect(edit.schema[1]).not.toHaveProperty('defaultValue');
    expect(
      configurationForm(valueFields(nodes, { access_mode: 1 }), true).defaults,
    ).toMatchObject({ count: 1 });
    expect(
      projectActiveConfig(valueFields(nodes, { access_mode: 0 }), {
        count: 1,
        group: 10,
      }),
    ).toEqual({ group: 10 });
    expect(
      projectActiveConfig(valueFields(nodes, { access_mode: 1 }), {
        count: 0,
        group: 10,
      }),
    ).toEqual({ count: 0, group: 10 });
    expect(
      projectActiveConfig(valueFields(nodes, { access_mode: 1 }), {
        count: 3,
        group: 40,
      }),
    ).toEqual({ group: 40 });
  });
});

describe('physical representation rules', () => {
  it('checks native byte length without changing the original input', () => {
    const node: Node = {
      kind: 'Field',
      path: 'unit',
      label: { kind: 'simple', value: 'Unit' },
      data_type: { kind: 'String' },
      rules: { required: true, unit_limit: { bytes: 64 } },
    };
    const validator = configurationForm([node], false).schema[0]?.rules as {
      safeParse: (s: string) => { success: boolean };
    };
    for (const [value, ok] of [
      ['表'.repeat(21), true],
      ['表'.repeat(22), false],
      [' x', false],
      ['x ', false],
      ['a\u0007b', false],
      ['1', true],
    ] as const) {
      expect(validator.safeParse(value).success).toBe(ok);
    }
  });
  it('checks the sibling width on every change and rejects hidden controls', () => {
    const digits: Node = {
      kind: 'Field',
      path: 'digits',
      label: { kind: 'simple', value: 'Digits' },
      data_type: { kind: 'Integer' },
      rules: {
        required: true,
        min: 0,
        scaled_maximum: { field: 'width', multiplier: 2 },
      },
    };
    const dep = configurationForm([digits], false).schema[0]?.dependencies as {
      rules: (values: { width: number }) => {
        safeParse: (n: number) => { success: boolean };
      };
    };
    expect(dep.rules({ width: 1 }).safeParse(2).success).toBe(true);
    expect(dep.rules({ width: 1 }).safeParse(3).success).toBe(false);
    expect(dep.rules({ width: 2 }).safeParse(3).success).toBe(true);
    const nodes: Node[] = [
      {
        kind: 'Field',
        path: 'group',
        label: { kind: 'simple', value: 'Group' },
        data_type: {
          kind: 'Enum',
          items: [{ key: 10, label: { kind: 'simple', value: 'Relay' } }],
        },
        rules: {
          point_variants: [{ key: 10, access_mode: 1, data_types: [2] }],
        },
      },
      field('mode', [
        { target: 'group', operator: 'In', value: [10, 40], effect: 'If' },
      ]),
    ];
    for (const access of [1, 2]) {
      const active = valueFields(nodes, { access_mode: access, data_type: 2 });
      expect(
        projectActiveConfig(active, { group: 10, mode: 'direct' }),
      ).toEqual(access === 1 ? { group: 10, mode: 'direct' } : { group: 10 });
    }
  });
});

it('applies a newly eligible command default without replacing an explicit or saved choice', () => {
  const command: Node[] = [
    {
      kind: 'Field',
      path: 'group',
      default_value: 12,
      label: { kind: 'simple', value: 'Command' },
      data_type: {
        kind: 'Enum',
        items: [12, 41, 200].map((key) => ({
          key,
          label: { kind: 'simple', value: String(key) },
        })),
      },
      rules: {
        parameter_variants: [
          { key: 12, data_types: [2], role: { kind: 'value' } },
          { key: 41, data_types: [2, 5], role: { kind: 'value' } },
          { key: 200, data_types: [0], role: { kind: 'value' } },
        ],
      },
    },
  ];
  const numeric = valueFields(command, { param_data_type: 2 });
  const other = valueFields(command, { param_data_type: 0 });
  expect([...parameterSelectorChanges(numeric, {}, true)]).toEqual([
    ['group', 12],
  ]);
  expect(parameterSelectorChanges(numeric, { group: 41 }, true).size).toBe(0);
  expect(parameterSelectorChanges(numeric, {}, false).size).toBe(0);
  expect([...parameterSelectorChanges(other, { group: 12 }, true)]).toEqual([
    ['group', undefined],
  ]);
  expect([...parameterSelectorChanges(numeric, { group: 200 }, false)]).toEqual(
    [['group', undefined]],
  );
});

it('binds action values to their wire representation and the complete output procedure', () => {
  const command: Node[] = [
    {
      kind: 'Field',
      path: 'group',
      default_value: 12,
      label: { kind: 'simple', value: 'Command' },
      data_type: {
        kind: 'Enum',
        items: [12, 41, 200].map((key) => ({
          key,
          label: { kind: 'simple', value: String(key) },
        })),
      },
      rules: {
        parameter_variants: [
          {
            key: 12,
            data_types: [2],
            role: { kind: 'output', index: 'index', procedure: 'mode' },
          },
          {
            key: 41,
            data_types: [5],
            role: { kind: 'output', index: 'index', procedure: 'mode' },
          },
          {
            key: 200,
            data_types: [0],
            role: { kind: 'confirmation', index: 'index' },
          },
        ],
      },
    },
  ];
  const [active] = valueFields(command, { param_data_type: 0 });
  if (active?.kind !== 'Field' || active.data_type.kind !== 'Enum')
    throw new Error('missing selector');
  expect(active.default_value).toBeUndefined();
  expect(active.data_type.items.map((item) => item.key)).toEqual([200]);
  const parameter = (
    group: number,
    dataType: number,
    index: number,
    mode = 'direct',
  ) => ({ dataType, required: true, driverConfig: { group, index, mode } });
  const relay = parameter(12, 2, 0);
  const analog = parameter(41, 5, 0);
  const restart = {
    dataType: 0,
    required: true,
    driverConfig: { group: 200, index: 0 },
  };
  expect(validActionParameters(command, [relay, analog])).toBe(true);
  expect(validActionParameters(command, [relay, analog, relay])).toBe(false);
  expect(
    validActionParameters(command, [relay, parameter(12, 2, 1, 'select')]),
  ).toBe(false);
  expect(validActionParameters(command, [parameter(12, 0, 0)])).toBe(false);
  expect(validActionParameters(command, [restart])).toBe(true);
  expect(
    validActionParameters(command, [{ ...restart, required: false }]),
  ).toBe(false);
  expect(
    validActionParameters(command, [{ ...restart, defaultValue: true }]),
  ).toBe(false);
  expect(validActionParameters(command, [restart, relay])).toBe(false);
  expect(validActionParameters(command, [parameter(200, 0, 1)])).toBe(false);
});
