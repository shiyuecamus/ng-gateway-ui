import { $t } from '@vben/locales';

/** Convert the decimal wire total to the grid pager's exact numeric range. */
export function gridPageTotal(total: string): number {
  const count =
    typeof total === 'string' && /^(?:0|[1-9]\d{0,19})$/.test(total)
      ? Number(total)
      : Number.NaN;
  if (!Number.isSafeInteger(count)) {
    throw new RangeError($t('ui.actionMessage.operationFailed'));
  }
  return count;
}
