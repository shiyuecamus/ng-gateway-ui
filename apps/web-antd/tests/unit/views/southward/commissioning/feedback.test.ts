import { describe, expect, it, vi } from 'vitest';

import { feedback, rule } from '#/views/southward/commissioning/feedback';

vi.mock('@vben/locales', () => ({ $t: (key: string) => key }));
describe('feedback engineering', () => {
  it('round trips exact values and the independent change and stability requirements', () => {
    const raw = {
      point_key: 'current',
      expected: { kind: 'constant', value: '9007199254740993' },
      basis: 'source_good',
      require_change: false,
      stable_ms: 200,
      timeout_ms: 5000,
      tolerance: null,
    };
    expect(feedback([rule(true, raw)])).toEqual([raw]);
    const data = rule(false);
    expect(data.kind).toBe('written');
    expect(data.point).toBe('');
    expect(() => feedback([data])).toThrow(/feedbackInvalid/);
  });
  it('rejects rounded numbers, duplicate bindings and impossible windows', () => {
    const data = {
      ...rule(true),
      point: 'current',
      literal: '9007199254740993',
    };
    expect(() => feedback([data])).toThrow(/scalarRequired/);
    data.literal = 'false';
    expect(() => feedback([data, data])).toThrow(/feedbackInvalid/);
    expect(() => feedback([{ ...data, stable: data.timeout }])).toThrow(
      /feedbackInvalid/,
    );
  });
});
