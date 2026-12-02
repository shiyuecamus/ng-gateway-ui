import { $t } from '@vben/locales';

const kibibyte = 1024n;
const mebibyte = kibibyte * kibibyte;
const gibibyte = mebibyte * kibibyte;
const signedLimit = 1n << 63n;

/** Format a persisted signed byte length without losing integer precision. */
export function formatArtifactBytes(size: string): string {
  if (typeof size !== 'string' || !/^(?:0|-?[1-9]\d{0,18})$/.test(size)) {
    throw new RangeError($t('ui.actionMessage.operationFailed'));
  }
  const bytes = BigInt(size);
  if (bytes < -signedLimit || bytes >= signedLimit) {
    throw new RangeError($t('ui.actionMessage.operationFailed'));
  }
  if (bytes === 0n) return '-';

  let scale = kibibyte;
  let unit = 'KB';
  if (bytes >= gibibyte) {
    scale = gibibyte;
    unit = 'GB';
  } else if (bytes >= mebibyte) {
    scale = mebibyte;
    unit = 'MB';
  }
  const magnitude = bytes < 0n ? -bytes : bytes;
  const hundredths = (magnitude * 100n + scale / 2n) / scale;
  const whole = hundredths / 100n;
  const fraction = (hundredths % 100n).toString().padStart(2, '0');
  return `${bytes < 0n ? '-' : ''}${whole}.${fraction}${unit}`;
}
