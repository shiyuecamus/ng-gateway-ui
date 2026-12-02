export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export interface FormatBytesOptions {
  /**
   * Label to use for 0 / non-finite.
   * - default: '-'
   */
  zero?: string;
  /**
   * Whether to include a space between value and unit.
   * - default: true
   */
  space?: boolean;
  /**
   * Whether to preserve sign for negative values.
   * - default: true
   */
  sign?: boolean;
}

/**
 * Human readable bytes formatter (binary/IEC-ish, base 1024).
 *
 * Examples:
 * - 0 -> '-' (by default)
 * - 1536 -> '1.50 KB'
 * - 1048576 -> '1.00 MB'
 */
export function formatBytesHuman(
  bytes?: null | number,
  options?: FormatBytesOptions,
): string {
  const zero = options?.zero ?? '-';
  const space = options?.space ?? true;
  const keepSign = options?.sign ?? true;

  const n = Number(bytes ?? 0);
  if (!Number.isFinite(n) || n === 0) return zero;

  const abs = Math.abs(n);
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let v = abs;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }

  let decimals = 2;
  if (u === 0) decimals = 0;
  else if (v >= 100) decimals = 0;
  else if (v >= 10) decimals = 1;

  const sign = keepSign && n < 0 ? '-' : '';
  const join = space ? ' ' : '';
  return `${sign}${v.toFixed(decimals)}${join}${units[u]}`;
}

export function formatRate(bytesPerSec?: null | number): string {
  const v = Number(bytesPerSec ?? 0);
  if (!Number.isFinite(v) || v === 0) return '-';
  return `${formatBytesHuman(v)}/s`;
}

export function formatMs(ms?: null | number): string {
  const v = Number(ms ?? 0);
  if (!Number.isFinite(v) || v <= 0) return '-';
  if (v < 1000) {
    let decimals = 0;
    if (v < 10) decimals = 2;
    else if (v < 100) decimals = 1;
    return `${v.toFixed(decimals)} ms`;
  }
  const s = v / 1000;
  if (s < 60) {
    const decimals = s < 10 ? 2 : 1;
    return `${s.toFixed(decimals)} s`;
  }
  const m = s / 60;
  return `${m.toFixed(1)} min`;
}

/** Convert the declared metrics duration into milliseconds for display. */
export function durationMilliseconds(
  duration?: null | { nanoseconds: number; seconds: string },
): number {
  if (!duration) return 0;
  return Number(duration.seconds) * 1000 + duration.nanoseconds / 1e6;
}
