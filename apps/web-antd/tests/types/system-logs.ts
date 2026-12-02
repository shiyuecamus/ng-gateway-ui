import type { SystemLogsRequest } from '../../../../packages/effects/layouts/src/widgets/preferences/blocks/logging/generated/system-logs-request';
import type {
  LogFileView,
  SystemLogsView,
} from '../../../../packages/effects/layouts/src/widgets/preferences/blocks/logging/generated/system-logs-view';

const request: SystemLogsRequest = null;
const file: LogFileView = {
  modified_at: '-9223372036854775808',
  name: 'report.log.1',
  size: '18446744073709551615',
};
const result: SystemLogsView = { files: [file] };
// @ts-expect-error File sizes must retain the full decimal value.
const lossy: LogFileView = { ...file, size: 9_007_199_254_740_992 };
void [request, result, lossy];
