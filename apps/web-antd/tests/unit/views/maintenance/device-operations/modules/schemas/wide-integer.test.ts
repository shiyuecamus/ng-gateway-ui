import { DataType } from '@vben/types';

import { describe, expect, it } from 'vitest';

import {
  boundInput,
  formRange,
  isCanonicalWideInteger,
  numericInput,
  readExactResponse,
  stringifyExact,
  withinRange,
} from '#/shared/scalar';

describe('exact wide integer control input', () => {
  it('keeps values beyond Number precision as unchanged JSON strings', () => {
    for (const [kind, value] of [
      [DataType.Int64, '-9223372036854775808'],
      [DataType.Int64, '9223372036854775807'],
      [DataType.UInt64, '18446744073709551615'],
      [DataType.UInt64, '9007199254740993'],
      [DataType.Int128, '-170141183460469231731687303715884105728'],
      [DataType.Int128, '170141183460469231731687303715884105727'],
    ] as const) {
      expect(isCanonicalWideInteger(value, kind)).toBe(true);
      const wire = JSON.stringify({ value });
      expect(JSON.parse(wire).value).toBe(value);
    }
  });

  it('rejects numeric, noncanonical and overflowing representations', () => {
    for (const value of [
      1,
      9_007_199_254_740_992,
      '+1',
      '01',
      '-0',
      '1.0',
      '1e3',
      ' 1',
      '',
    ]) {
      for (const kind of [DataType.Int64, DataType.UInt64, DataType.Int128]) {
        expect(isCanonicalWideInteger(value, kind)).toBe(false);
      }
    }
    expect(isCanonicalWideInteger('9223372036854775808', DataType.Int64)).toBe(
      false,
    );
    expect(isCanonicalWideInteger('-1', DataType.UInt64)).toBe(false);
    expect(
      isCanonicalWideInteger('18446744073709551616', DataType.UInt64),
    ).toBe(false);
    expect(
      isCanonicalWideInteger(
        '170141183460469231731687303715884105728',
        DataType.Int128,
      ),
    ).toBe(false);
  });
});

describe('logical range endpoints', () => {
  it('compares wide values without a Number conversion', () => {
    const min = '9007199254740993';
    const max = '9007199254740994';
    for (const kind of [
      DataType.Int64,
      DataType.UInt64,
      DataType.Int128,
      DataType.Timestamp,
    ]) {
      expect(withinRange(kind, min, max, min)).toBe(true);
      expect(withinRange(kind, min, max, max)).toBe(true);
      expect(withinRange(kind, min, max, '9007199254740992')).toBe(false);
      expect(withinRange(kind, min, max, '9007199254740995')).toBe(false);
      expect(withinRange(kind, max, min)).toBe(false);
      expect(withinRange(kind, Number(min), max)).toBe(false);
    }
  });
  it('rejects mixed, non-finite, fractional integer and unrepresentable float limits', () => {
    expect(withinRange(DataType.Int16, 0, 32_767, 0)).toBe(true);
    expect(withinRange(DataType.Int16, 0, 32_768)).toBe(false);
    expect(withinRange(DataType.Int16, 0.1, 5)).toBe(false);
    expect(withinRange(DataType.Float32, 0.1, 1, 0.5)).toBe(true);
    expect(withinRange(DataType.Float32, Math.fround(0.1), 1, 0.5)).toBe(true);
    expect(withinRange(DataType.Float32, 0.1, 1, 0.1)).toBe(true);
    expect(withinRange(DataType.Float32, 0.100_000_000_1, 1)).toBe(false);
    expect(withinRange(DataType.Float32, 16_777_217, 16_777_218)).toBe(false);
    expect(withinRange(DataType.Float64, 0.1, 1)).toBe(true);
    expect(withinRange(DataType.Float64, '1', 2)).toBe(false);
    expect(withinRange(DataType.Float64, Number.NEGATIVE_INFINITY, 5)).toBe(
      false,
    );
    expect(withinRange(DataType.Binary, 0, 1)).toBe(false);
  });
});

it('normalizes declared Float32 bounds and preserves signed zeros and exact large integers on wire', () => {
  const kind = DataType.Float32;
  expect(formRange(kind, '0.1', '1', '0.5')).toBe(true);
  expect(formRange(kind, '0.1', '1', '0.099999994')).toBe(false);
  expect(formRange(kind, '0.1', '1', '0.10000001')).toBe(true);
  expect(boundInput(kind, '0.1')).toBe(0.1);
  expect(boundInput(kind, '')).toBeNull();
  for (const token of [
    '1e-500',
    '-1e-500',
    '0.10000000000000001',
    '1.00000000000000001',
    '16777217.0',
    '-1e-50',
    '1e9999',
    '3.4028236e38',
    '[]',
    '"0.1"',
  ]) {
    expect(() => boundInput(kind, token)).toThrow();
    expect(formRange(kind, token, '1')).toBe(false);
  }
  for (const token of [
    '0.1',
    '1e-1',
    '0.100000001490116119384765625',
    '-0.0',
    '0',
    '16777216.0',
  ]) {
    expect(numericInput(kind, token)).toBeDefined();
  }
  const original = '{"maximum":12345678901234567168,"minimum":-0.0}';
  expect(stringifyExact(readExactResponse(original))).toBe(original);
  expect(() => readExactResponse('{"value":9007199254740993}')).toThrow();
});
