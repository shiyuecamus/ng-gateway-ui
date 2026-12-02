import type { PluginPageRequest } from '../../src/api/generated/plugin-page-request';
import type {
  PluginPageRecord,
  PluginPageView,
} from '../../src/api/generated/plugin-page-view';

const query: PluginPageRequest = {
  plugin_type: 'fixture',
  source: 0,
  os_type: 2,
  os_arch: 1,
};
const row: PluginPageRecord = {
  id: 7,
  name: 'Fixture',
  description: null,
  plugin_type: 'fixture',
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
const page: PluginPageView = {
  records: [row],
  total: '1',
  pages: 1,
  page: 1,
  page_size: 50,
};
// @ts-expect-error The old camelCase artifact type is absent from the request.
const legacy: PluginPageRequest = { pluginType: 'fixture' };
// @ts-expect-error Native operating system codes are a closed numeric enum.
const unsupportedOs: PluginPageRequest = { os_type: 4 };
// @ts-expect-error Persisted artifact sizes never use JavaScript numbers on the wire.
const numericSize: PluginPageRecord = { ...row, size: 1 };
void [query, page, legacy, unsupportedOs, numericSize];
