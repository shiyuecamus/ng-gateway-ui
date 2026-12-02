import type { SystemLogCleanupRequest } from '../../../../packages/effects/layouts/src/widgets/preferences/blocks/logging/generated/system-log-cleanup-request';
import type { SystemLogCleanupView } from '../../../../packages/effects/layouts/src/widgets/preferences/blocks/logging/generated/system-log-cleanup-view';

const preview: SystemLogCleanupRequest = { dry_run: true };
const result: SystemLogCleanupView = {
  deleted: [],
  freed_bytes: '9007199254740993',
  protected_active: ['current.log'],
};
// @ts-expect-error The original preview flag is rejected by the wire contract.
const retired: SystemLogCleanupRequest = { dryRun: true };
void [preview, result, retired];
