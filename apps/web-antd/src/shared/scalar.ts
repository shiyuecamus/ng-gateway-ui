import { DataType } from '@vben/types';

/** Validate the exact JSON control representation without ever passing through Number. */
export function isCanonicalWideInteger(
  value: unknown,
  dataType: number,
): boolean {
  if (
    typeof value !== 'string' ||
    value.length > 40 ||
    !/^(?:0|-?[1-9]\d*)$/.test(value)
  ) {
    return false;
  }
  const integer = BigInt(value);
  switch (dataType) {
    case DataType.Int64:
    case DataType.Timestamp: {
      return integer >= -(1n << 63n) && integer < 1n << 63n;
    }
    case DataType.Int128: {
      return integer >= -(1n << 127n) && integer < 1n << 127n;
    }
    case DataType.UInt64: {
      return integer >= 0n && integer < 1n << 64n;
    }
    default: {
      return false;
    }
  }
}

/** Binary JSON has no prefix, casing variants or transport-specific base64 fallback. */
export function isCanonicalBinary(input: unknown): input is string {
  return (
    typeof input === 'string' &&
    input.length % 2 === 0 &&
    !/[^0-9a-f]/.test(input)
  );
}

export function isWideInteger(kind: number): boolean {
  return (
    kind === DataType.Int64 ||
    kind === DataType.UInt64 ||
    kind === DataType.Int128
  );
}

/** A timestamp in a gateway command is a signed, decimal millisecond count. */
export function usesDecimalText(kind: number): boolean {
  return kind === DataType.Timestamp || isWideInteger(kind);
}

const narrowIntegers = new Map<number, [number, number]>([
  [DataType.Int8, [-128, 127]],
  [DataType.Int16, [-32_768, 32_767]],
  [DataType.Int32, [-2_147_483_648, 2_147_483_647]],
  [DataType.UInt8, [0, 255]],
  [DataType.UInt16, [0, 65_535]],
  [DataType.UInt32, [0, 4_294_967_295]],
]);

/** Only genuine ECMAScript raw numbers have the internal JSON brand. */
type NumberToken = { readonly rawJSON: string };
type Numeric = number | NumberToken;
const json = JSON as JSON & {
  isRawJSON: (value: unknown) => boolean;
  rawJSON: (text: string) => NumberToken;
};

const decimalPattern = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?(?:e([+-]?\d+))?$/i;

interface Decimal {
  digits: string;
  exponent: number;
  negative: boolean;
}

/** Normalize without rounding, expanding exponents or allocating a BigInt for arbitrary input. */
function decimal(text: string): Decimal | undefined {
  const match = decimalPattern.exec(text);
  if (!match || match[0].length !== text.length) return;
  const fraction = match[3] ?? '';
  const significant = ((match[2] ?? '') + fraction).replace(/^0+/, '');
  const negative = match[1] === '-';
  if (!significant) return { digits: '', exponent: 0, negative };
  let end = significant.length;
  while (end > 0 && significant[end - 1] === '0') end--;
  const digits = significant.slice(0, end);
  const exponent =
    Number(match[4] ?? 0) -
    fraction.length +
    significant.length -
    digits.length;
  if (
    digits.length > 1075 ||
    !Number.isSafeInteger(exponent) ||
    exponent < -1074 ||
    exponent > 308
  )
    return;
  return { digits, exponent, negative };
}

function equal(a: Decimal, b?: Decimal) {
  return (
    b !== undefined &&
    a.negative === b.negative &&
    a.digits === b.digits &&
    a.exponent === b.exponent
  );
}

/** Recover the exact finite IEEE significand, including subnormal values. */
function binaryEquals(input: Decimal, value: number) {
  const buffer = new DataView(new ArrayBuffer(8));
  buffer.setFloat64(0, Math.abs(value));
  const bits = buffer.getBigUint64(0);
  const biased = Number(bits >> 52n);
  const power = BigInt(Math.max(biased, 1) - 1075);
  const mantissa =
    (bits & ((1n << 52n) - 1n)) | (biased === 0 ? 0n : 1n << 52n);
  // The ES2015 build lowers exponentiation to Math.pow, which rejects BigInt.
  // Only fractions reach this point. decimal() limits the scale to 1074 places.
  const scale = BigInt(`1${'0'.repeat(-input.exponent)}`);
  return BigInt(input.digits) << -power === mantissa * scale;
}

/** Decimal spelling of the shortest binary32 round trip, before widening for JS. */
function singleText(value: number) {
  for (let digits = 1; digits <= 9; digits++) {
    const text = value.toPrecision(digits);
    if (Object.is(Math.fround(Number(text)), value)) return text;
  }
  throw new RangeError('Float32');
}

function accepted(input: Decimal, value: number, single: boolean) {
  if (
    !Number.isFinite(value) ||
    input.negative !== (value < 0 || Object.is(value, -0))
  )
    return false;
  if (value === 0) return input.digits === '';
  if (Number.isInteger(value))
    return (
      input.exponent >= 0 && equal(input, decimal(BigInt(value).toString()))
    );
  if (input.exponent >= 0) return false;
  return (
    equal(input, decimal(single ? singleText(value) : String(value))) ||
    binaryEquals(input, value)
  );
}

export function isNumberToken(value: unknown): value is NumberToken {
  return typeof value === 'object' && value !== null && json.isRawJSON(value);
}

/** Retain a non-roundtripping source until its declared rank and element type are available. */
function preserveNumber(text: string, value: number): Numeric {
  if (!Number.isFinite(value)) throw new RangeError('JSON number');
  if (Object.is(value, -0)) {
    // Negative underflow is indistinguishable from signed zero after parsing.
    return json.rawJSON(decimal(text)?.digits === '' ? '-0.0' : text);
  }
  // The shortest rendering of a binary integer may denote another integer.
  const canonical = numericText(value);
  if (text === canonical) return value;
  const spelling = decimal(text);
  if (spelling && equal(spelling, decimal(canonical))) return value;
  return json.rawJSON(text);
}

/** JSON.parse supplies the original numeric token even when its Number has underflowed.
 * Without source access the browser cannot authorize a numeric control. */
export function parseExactJson(text: string): unknown {
  return JSON.parse(
    text,
    (_key: string, value: unknown, context?: { source?: string }) => {
      if (typeof value !== 'number') return value;
      if (!context?.source)
        throw new TypeError('JSON number source unavailable');
      return preserveNumber(context.source, value);
    },
  );
}

export function numericText(value: unknown): string {
  if (isNumberToken(value)) return value.rawJSON;
  if (Object.is(value, -0)) return '-0.0';
  if (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    !Number.isSafeInteger(value)
  )
    return BigInt(value).toString();
  return String(value);
}

export function isNumericKind(kind: number) {
  return (
    kind === DataType.Float32 ||
    kind === DataType.Float64 ||
    narrowIntegers.has(kind)
  );
}

/** Bind original decimal text to the same width and exactness policy as NGValue. */
export function numericInput(kind: number, raw: unknown): Numeric | undefined {
  if (typeof raw !== 'number' && typeof raw !== 'string' && !isNumberToken(raw))
    return;
  const token = numericText(raw);
  const input = decimal(token);
  if (!input) return;
  const n = Number(token);
  const bounds = narrowIntegers.get(kind);
  if (bounds) {
    if (
      input.exponent < 0 ||
      !Number.isSafeInteger(n) ||
      n < bounds[0] ||
      n > bounds[1]
    )
      return;
    return n === 0 ? 0 : n;
  }
  if (kind !== DataType.Float32 && kind !== DataType.Float64) return;
  const single = kind === DataType.Float32;
  if (!accepted(input, single ? Math.fround(n) : n, single)) return;
  return preserveNumber(token, n);
}

/** Bounds first enter the gateway as binary64, then normalize to the logical width. */
function endpoint(value: unknown, kind: number): number | undefined {
  if (typeof value !== 'number' && !isNumberToken(value)) return;
  if (kind !== DataType.Float32) {
    const checked = numericInput(kind, value);
    return checked === undefined ? undefined : Number(numericText(checked));
  }
  const stored = numericInput(DataType.Float64, value);
  if (stored === undefined) return;
  const n = Number(numericText(stored));
  const wire = Math.fround(n);
  if (wire !== n && numericInput(kind, n) === undefined) return;
  return wire;
}

/** Form inputs hold text until validation. Wire bounds retain their number/string distinction. */
export function boundInput(
  kind: number,
  value: unknown,
): null | number | string {
  if (value === null || value === undefined || value === '') return null;
  if (usesDecimalText(kind)) {
    if (typeof value === 'string' && isCanonicalWideInteger(value, kind))
      return value;
  } else {
    const parsed = typeof value === 'string' ? parseExactJson(value) : value;
    if (
      (typeof parsed === 'number' || isNumberToken(parsed)) &&
      endpoint(parsed, kind) !== undefined
    )
      return Number(numericText(parsed));
  }
  throw new RangeError('NumericBound');
}

export function withinRange(
  kind: number,
  lower?: unknown,
  upper?: unknown,
  value?: unknown,
): boolean {
  if (usesDecimalText(kind)) {
    for (const bound of [lower, upper]) {
      if (
        bound !== null &&
        bound !== undefined &&
        !isCanonicalWideInteger(bound, kind)
      )
        return false;
    }
    if (value !== undefined && !isCanonicalWideInteger(value, kind))
      return false;
    const min = typeof lower === 'string' ? BigInt(lower) : undefined;
    const max = typeof upper === 'string' ? BigInt(upper) : undefined;
    if (min !== undefined && max !== undefined && min > max) return false;
    if (typeof value !== 'string') return value === undefined;
    const actual = BigInt(value);
    return (
      (min === undefined || actual >= min) &&
      (max === undefined || actual <= max)
    );
  }
  const min =
    lower === null || lower === undefined ? undefined : endpoint(lower, kind);
  const max =
    upper === null || upper === undefined ? undefined : endpoint(upper, kind);
  if (
    (lower !== null && lower !== undefined && min === undefined) ||
    (upper !== null && upper !== undefined && max === undefined) ||
    (min !== undefined && max !== undefined && min > max)
  )
    return false;
  if (value === undefined) return true;
  const typed = numericInput(kind, value);
  if (typed === undefined) return false;
  const n = Number(numericText(typed));
  const actual = kind === DataType.Float32 ? Math.fround(n) : n;
  return (
    (min === undefined || actual >= min) && (max === undefined || actual <= max)
  );
}

/** Numeric defaults are edited as text. This is also the only conversion of
 * typed form limits before serialization to the management API. */
export function formRange(
  kind: number,
  lower: unknown,
  upper: unknown,
  value?: unknown,
) {
  try {
    return withinRange(
      kind,
      boundInput(kind, lower),
      boundInput(kind, upper),
      value,
    );
  } catch {
    return false;
  }
}

/** Encode signed zero and large exact binary integers before an HTTP library
 * can copy a raw JSON object into an unbranded object. */
export function stringifyExact(value: unknown, indent?: number): string {
  return JSON.stringify(
    value,
    (_key, entry: unknown) => {
      if (typeof entry !== 'number') return entry;
      if (!Number.isFinite(entry))
        throw new RangeError('Non-finite JSON number');
      if (Object.is(entry, -0)) return json.rawJSON('-0.0');
      if (Number.isInteger(entry) && !Number.isSafeInteger(entry))
        return json.rawJSON(BigInt(entry).toString());
      return entry;
    },
    indent,
  );
}

/** Keep a server-supplied, already admitted number intact when JS's shortest
 * printing convention differs from the gateway's exact integer spelling. */
export function readExactResponse(data: unknown): unknown {
  if (typeof data !== 'string' || data === '') return data;
  return JSON.parse(
    data,
    (_key: string, entry: unknown, context?: { source?: string }) => {
      if (typeof entry !== 'number') return entry;
      if (!Number.isFinite(entry) || !context?.source)
        throw new RangeError('Invalid numeric response');
      const parsed = decimal(context.source);
      if (!parsed || !accepted(parsed, entry, false))
        throw new RangeError('Lossy numeric response');
      return preserveNumber(context.source, entry);
    },
  );
}
