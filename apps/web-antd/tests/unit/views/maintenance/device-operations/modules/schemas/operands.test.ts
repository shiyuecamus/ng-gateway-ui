import type { Operand } from '#/views/maintenance/device-operations/modules/schemas';

import { DataType } from '@vben/types';

import { describe, expect, it, vi } from 'vitest';

import {
  actionOperands,
  initialValues,
  operandsInput,
} from '#/views/maintenance/device-operations/modules/schemas';

vi.mock('@vben/locales', () => ({ $t: (key: string) => key }));
vi.mock('@vben/common-ui', () => ({ z: {} }));

function field(key: string, type: number, optional = false): Operand {
  return { key, type, name: key, required: !optional, rank: -1, method: true };
}

describe('typed point and Method intent', () => {
  it('keeps zero inputs, dotted names, reserved-looking names and false separate from timeout', () => {
    expect(operandsInput([], { timeout_ms: 5000 }, false)).toEqual({});
    const enabled = field('a.b', DataType.Boolean);
    const fields = [
      field('timeout_ms', DataType.Int32),
      enabled,
      field('__proto__', DataType.UInt64),
    ];
    const result = operandsInput(
      fields,
      {
        timeout_ms: 5000,
        argument_0: 0,
        argument_1: 'false',
        argument_2: '18446744073709551615',
      },
      false,
    );
    expect(JSON.stringify(result)).toBe(
      '{"timeout_ms":0,"a.b":false,"__proto__":"18446744073709551615"}',
    );
    expect(initialValues([{ ...enabled, initial: false }])).toEqual({
      timeout_ms: 5000,
      argument_0: 'false',
    });
  });
  it('distinguishes omitted trailing optional arguments from a null string or an empty value', () => {
    const fields = [
      field('message', DataType.String, true),
      field('payload', DataType.Binary, true),
    ];
    expect(operandsInput(fields, {}, false)).toEqual({});
    expect(
      operandsInput(fields, { argument_0: 'null', argument_1: '""' }, false),
    ).toEqual({ message: null, payload: '' });
    expect(operandsInput(fields, { argument_0: '""' }, false)).toEqual({
      message: '',
    });
    expect(() => operandsInput(fields, { argument_1: '""' }, false)).toThrow(
      /trailing/,
    );
    expect(() =>
      operandsInput([field('value', DataType.Boolean)], {}, false),
    ).toThrow(/required/);
  });
  it('preserves input matrix dimensions and rejects unrepresentable literals before operator confirmation', () => {
    const fields = [
      { ...field('matrix', DataType.Int64), rank: 2, dimensions: [2, 3] },
    ];
    const input = { dimensions: [2, 1], values: ['-1', '9007199254740993'] };
    expect(
      operandsInput(fields, { argument_0: JSON.stringify(input) }, false),
    ).toEqual({ matrix: input });
    for (const invalid of [
      '{"dimensions":[2,1],"values":["1",9007199254740993]}',
      '{"dimensions":[3,1],"values":["1","2","3"]}',
      '{"dimensions":[2,2],"values":["1","2"]}',
      '{"dimensions":[2,0],"values":[]}',
      '[["1"],["2"]]',
    ])
      expect(() =>
        operandsInput(fields, { argument_0: invalid }, false),
      ).toThrow(/invalid/);
  });
  it('checks logical input bounds before displaying a write and keeps a single scalar', () => {
    const p = {
      ...field('target', DataType.UInt8),
      maximum: 21,
      method: false,
    };
    expect(operandsInput([p], { argument_0: 0 }, true)).toBe(0);
    for (const value of [22, 1.1, -1, Number.NaN, '12'])
      expect(() => operandsInput([p], { argument_0: value }, true)).toThrow(
        /invalid/,
      );
  });
});

it('maps structure members by position, validates enum codes and leaves server defaults omitted', () => {
  const record = 'nsu=urn:example;s=Record';
  const choice = 'nsu=urn:example;s=Mode';
  const signature = {
    server_uri: 'urn:example',
    object_id: 'i=1',
    declaration: 'i=1',
    method_id: 'i=2',
    defaults: [{ name: 'bias', value: 9 }],
    outputs: [],
    inputs: [
      {
        name: 'request',
        type_id: record,
        data_type: null,
        value_rank: -1,
        dimensions: [],
        optional: false,
      },
      {
        name: 'mode',
        type_id: choice,
        data_type: DataType.Int32,
        value_rank: -1,
        dimensions: [],
        optional: false,
      },
      {
        name: 'bias',
        type_id: 'i=6',
        data_type: DataType.Int32,
        value_rank: -1,
        dimensions: [],
        optional: true,
      },
    ],
    types: [
      {
        type_id: choice,
        base_type_id: 'i=29',
        name: 'Mode',
        definition: {
          kind: 'enumeration' as const,
          literals: [
            { name: 'Idle', value: 0 },
            { name: 'Auto', value: 7 },
          ],
        },
      },
      {
        type_id: record,
        base_type_id: 'i=22',
        name: 'Record',
        definition: {
          kind: 'structure' as const,
          encoding_id: 'nsu=urn:example;s=Binary',
          optional_fields: true,
          fields: [
            {
              field: {
                name: 'a.b',
                type_id: 'i=9',
                data_type: DataType.UInt64,
                value_rank: -1,
                dimensions: [],
                optional: false,
              },
              max_string_length: 0,
            },
            {
              field: {
                name: '__proto__',
                type_id: 'i=12',
                data_type: DataType.String,
                value_rank: -1,
                dimensions: [],
                optional: true,
              },
              max_string_length: 3,
            },
          ],
        },
      },
    ],
  };
  const model = {
    name: 'Move',
    id: 11,
    deviceId: 2,
    command: 'move',
    inputs: [],
    target: {
      kind: 'opcua_method' as const,
      effect: { kind: 'authority' as const },
      output_limit: 1024,
      signature,
    },
  };
  const fields = actionOperands(model);
  expect(initialValues(fields)).toEqual({ timeout_ms: 5000 });
  expect(fields[2]?.serverDefault).toBe('9');
  const supplied = {
    argument_0_0: '9007199254740993',
    argument_0_1: '"xyz"',
    argument_1: 0,
  };
  expect(JSON.stringify(operandsInput(fields, supplied, false))).toBe(
    '{"request":{"a.b":"9007199254740993","__proto__":"xyz"},"mode":0}',
  );
  expect(() =>
    operandsInput(fields, { ...supplied, argument_1: 2 }, false),
  ).toThrow(/invalid/);
  expect(() =>
    operandsInput(fields, { ...supplied, argument_0_1: '"wide"' }, false),
  ).toThrow(/invalid/);
  expect(() => operandsInput(fields, { argument_1: 7 }, false)).toThrow(
    /required/,
  );
  const [request] = signature.inputs;
  if (!request) throw new Error('Missing request operand in Method fixture');
  const array = actionOperands({
    ...model,
    target: {
      ...model.target,
      signature: {
        ...signature,
        inputs: [{ ...request, value_rank: 1, dimensions: [3] }],
      },
    },
  });
  const recordArray = [{ 'a.b': '9007199254740993' }];
  expect(
    operandsInput(array, { argument_0: JSON.stringify(recordArray) }, false),
  ).toEqual({ request: recordArray });
  expect(() =>
    operandsInput(array, { argument_0: '[{"a.b":32}]' }, false),
  ).toThrow(/invalid/);
});
