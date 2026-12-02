import type { DriverPageRequest } from '../../src/api/generated/driver-page-request';
import type {
  DriverPageRecord,
  DriverPageView,
} from '../../src/api/generated/driver-page-view';

const query: DriverPageRequest = {
  driver_type: 'fixture',
  source: 0,
  os_type: 2,
  os_arch: 1,
};
const row: DriverPageRecord = {
  id: 7,
  name: 'Fixture',
  description: null,
  driver_type: 'fixture',
  source: 0,
  version: '1.0.0',
  boot_contract: 'boot',
  sdk_version: '0.0.0-boot',
  os_type: 2,
  os_arch: 1,
  size: '8589934592134217727',
  path: 'fixture',
  checksum: 'fixture',
  metadata: { config: [5, null] },
  created_at: null,
  updated_at: null,
};
const page: DriverPageView = {
  records: [row],
  total: '1',
  pages: 1,
  page: 1,
  page_size: 50,
};
// @ts-expect-error The old camelCase artifact type is absent from the request.
const legacy: DriverPageRequest = { driverType: 'fixture' };
// @ts-expect-error Native operating system codes are a closed numeric enum.
const unsupportedOs: DriverPageRequest = { os_type: 4 };
// @ts-expect-error Persisted artifact sizes never use JavaScript numbers on the wire.
const numericSize: DriverPageRecord = { ...row, size: 1 };
void [query, page, legacy, unsupportedOs, numericSize];
