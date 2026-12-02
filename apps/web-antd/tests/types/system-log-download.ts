import type { SystemLogDownloadRequest } from '../../../../packages/effects/layouts/src/widgets/preferences/blocks/logging/generated/system-log-download-request';

const request: SystemLogDownloadRequest = { files: ['report.log.1'] };
// @ts-expect-error File selection uses basenames.
const invalid: SystemLogDownloadRequest = { files: [7] };
void [request, invalid];
