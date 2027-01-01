import type { JsonValue } from '#/api/generated/commissioning-select-request';

import { object, tr } from './workspace';

export interface EditRule {
  point: string;
  kind: 'argument' | 'constant' | 'written';
  argument: string;
  literal: string;
  basis: 'complete_read' | 'source_good';
  changed: boolean;
  stable: number;
  timeout: number;
  tolerance?: number;
}

/** Decode a persisted rule rather than inferring a feedback point from the command name. */
export function rule(action: boolean, raw?: unknown): EditRule {
  const data = object(raw);
  const source = object(data.expected);
  const fallback = action ? 'constant' : 'written';
  const kind = source.kind;
  return {
    point: typeof data.point_key === 'string' ? data.point_key : '',
    kind:
      kind === 'constant' || kind === 'argument' || kind === 'written'
        ? kind
        : fallback,
    argument: typeof source.key === 'string' ? source.key : '',
    literal: source.value === undefined ? '' : JSON.stringify(source.value),
    basis: data.basis === 'complete_read' ? 'complete_read' : 'source_good',
    changed: data.require_change !== false,
    stable: typeof data.stable_ms === 'number' ? data.stable_ms : 0,
    timeout: typeof data.timeout_ms === 'number' ? data.timeout_ms : 5000,
    tolerance: typeof data.tolerance === 'number' ? data.tolerance : undefined,
  };
}

function literal(input: string) {
  const value: unknown = JSON.parse(input);
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (!Number.isInteger(value) || Number.isSafeInteger(value))
  )
    return value;
  throw new Error(tr('scalarRequired'));
}

function expectation(row: EditRule): JsonValue {
  switch (row.kind) {
    case 'argument': {
      return { kind: row.kind, key: row.argument.trim() };
    }
    case 'constant': {
      return { kind: row.kind, value: literal(row.literal) };
    }
    case 'written': {
      return { kind: row.kind };
    }
  }
}
export function feedback(rules: EditRule[]): JsonValue[] {
  const seen = new Set<string>();
  return rules.map((row) => {
    const key = row.point.trim();
    if (
      !key ||
      seen.has(key) ||
      (row.kind === 'argument' && !row.argument.trim()) ||
      !Number.isInteger(row.stable) ||
      !Number.isInteger(row.timeout) ||
      row.stable < 0 ||
      row.timeout > 300_000 ||
      row.timeout <= row.stable
    )
      throw new Error(tr('feedbackInvalid'));
    seen.add(key);
    return {
      point_key: key,
      expected: expectation(row),
      basis: row.basis,
      require_change: row.changed,
      stable_ms: row.stable,
      timeout_ms: row.timeout,
      tolerance: row.tolerance ?? null,
    };
  });
}
