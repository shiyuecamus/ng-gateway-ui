import type {
  ConfigureInterfaceRequest,
  WifiDisconnectRequest,
} from '../../../../packages/types/src/generated/network-request';
import type {
  NetworkInterfaceSummary,
  SavedWifiConnection,
} from '../../../../packages/types/src/generated/network-view';

const command: ConfigureInterfaceRequest = {
  ip_config: { method: 'static', ip_address: '192.0.2.20', prefix_length: 24 },
};
const retire: WifiDisconnectRequest = { disable_autoconnect: true };
// @ts-expect-error The old camelCase command field is no longer declared.
const retired: ConfigureInterfaceRequest = { ipConfig: { method: 'dhcp' } };

declare const summary: NetworkInterfaceSummary;
declare const saved: SavedWifiConnection;
const bytes: null | string = summary.rx_bytes;
const lastConnected: null | string = saved.last_connected;
// @ts-expect-error Observed byte counters retain all unsigned 64 bits.
const rounded: null | number = summary.rx_bytes;
// @ts-expect-error Saved profiles expose no credentials.
const password = saved.password;

void [command, retire, retired, bytes, lastConnected, rounded, password];
