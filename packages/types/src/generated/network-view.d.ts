// Generated from the Rust management network contract.

export type NetworkView =
  | ApStatus
  | boolean
  | NetworkCapabilities
  | NetworkInterfaceDetail
  | NetworkInterfaceSummary[]
  | SavedWifiConnection[]
  | WifiConnectPreflight
  | WifiScanResult
  | WifiStaStatus
  | WiredStatus;
/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * Wireless operating mode.
 */
export type WifiMode = 'ad_hoc' | 'ap' | 'station' | 'unknown';
/**
 * Wireless frequency band.
 */
export type WifiBand = '2.4ghz' | '5ghz' | '6ghz' | 'unknown';
/**
 * Security reported for the association.
 */
export type WifiSecurity =
  | 'OPEN'
  | 'UNKNOWN'
  | 'WEP'
  | 'WPA2_ENTERPRISE'
  | 'WPA2_PSK'
  | 'WPA3_SAE'
  | 'WPA_ENTERPRISE'
  | 'WPA_PSK';

/**
 * Current state of a native network interface.
 */
export interface NetworkInterfaceSummary {
  /**
   * AP SSID (if Wi-Fi AP mode).
   */
  ap_ssid: null | string;
  /**
   * Connected SSID (if Wi-Fi STA mode).
   */
  connected_ssid: null | string;
  /**
   * Human-readable display name.
   */
  display_name: null | string;
  /**
   * Current IPv4 configuration when known.
   */
  ipv4: Ipv4Config | null;
  /**
   * Current IPv6 configuration when known.
   */
  ipv6: Ipv6Config | null;
  /**
   * Kind.
   */
  kind:
    | 'bridge'
    | 'ethernet'
    | 'loopback'
    | 'unknown'
    | 'virtual'
    | 'vlan'
    | 'wifi';
  /**
   * Link state.
   */
  link_state: 'dormant' | 'down' | 'unknown' | 'up';
  /**
   * Mac address.
   */
  mac_address: null | string;
  /**
   * System interface name (e.g. "eth0", "wlan0", "enp2s0").
   */
  name: string;
  /**
   * Rx bytes since boot.
   */
  rx_bytes: DecimalU64 | null;
  /**
   * Signal strength in dBm (if Wi-Fi STA).
   */
  signal_dbm: null | number;
  /**
   * Signal quality percentage [0-100].
   */
  signal_quality: null | number;
  /**
   * Link speed in Mbps.
   */
  speed_mbps: null | number;
  /**
   * Tx bytes since boot.
   */
  tx_bytes: DecimalU64 | null;
  /**
   * Wi-Fi mode (if wireless).
   */
  wifi_mode: null | WifiMode;
}
/**
 * Current IPv4 addressing and DNS information.
 */
export interface Ipv4Config {
  /**
   * Addresses.
   */
  addresses: IpAddressView[];
  /**
   * Dns.
   */
  dns: string[];
  /**
   * Gateway.
   */
  gateway: null | string;
  /**
   * Method.
   */
  method: 'dhcp' | 'disabled' | 'static';
  /**
   * DNS search domains configured on this interface.
   */
  search_domains: string[];
}
/**
 * An interface address and its prefix.
 */
export interface IpAddressView {
  /**
   * Address.
   */
  address: string;
  /**
   * Prefix length.
   */
  prefix_length: number;
}
/**
 * Current IPv6 addressing and DNS information.
 */
export interface Ipv6Config {
  /**
   * Addresses.
   */
  addresses: IpAddressView[];
  /**
   * Dns.
   */
  dns: string[];
  /**
   * Gateway.
   */
  gateway: null | string;
  /**
   * Method.
   */
  method: 'dhcp' | 'disabled' | 'static';
}
/**
 * Interface state with its driver and packet counters.
 */
export interface NetworkInterfaceDetail {
  /**
   * AP SSID (if Wi-Fi AP mode).
   */
  ap_ssid: null | string;
  /**
   * Connected SSID (if Wi-Fi STA mode).
   */
  connected_ssid: null | string;
  /**
   * Human-readable display name.
   */
  display_name: null | string;
  /**
   * Driver name.
   */
  driver: null | string;
  /**
   * Firmware version.
   */
  firmware_version: null | string;
  /**
   * Current IPv4 configuration when known.
   */
  ipv4: Ipv4Config | null;
  /**
   * Current IPv6 configuration when known.
   */
  ipv6: Ipv6Config | null;
  /**
   * Kind.
   */
  kind:
    | 'bridge'
    | 'ethernet'
    | 'loopback'
    | 'unknown'
    | 'virtual'
    | 'vlan'
    | 'wifi';
  /**
   * Link state.
   */
  link_state: 'dormant' | 'down' | 'unknown' | 'up';
  /**
   * Mac address.
   */
  mac_address: null | string;
  /**
   * MTU.
   */
  mtu: null | number;
  /**
   * System interface name (e.g. "eth0", "wlan0", "enp2s0").
   */
  name: string;
  /**
   * NetworkManager connection UUID (Linux only).
   */
  nm_connection_uuid: null | string;
  /**
   * Rx bytes since boot.
   */
  rx_bytes: DecimalU64 | null;
  /**
   * Rx errors.
   */
  rx_errors: DecimalU64 | null;
  /**
   * Rx/Tx packet counters.
   */
  rx_packets: DecimalU64 | null;
  /**
   * Signal strength in dBm (if Wi-Fi STA).
   */
  signal_dbm: null | number;
  /**
   * Signal quality percentage [0-100].
   */
  signal_quality: null | number;
  /**
   * Link speed in Mbps.
   */
  speed_mbps: null | number;
  /**
   * Tx bytes since boot.
   */
  tx_bytes: DecimalU64 | null;
  /**
   * Tx errors.
   */
  tx_errors: DecimalU64 | null;
  /**
   * Tx packets.
   */
  tx_packets: DecimalU64 | null;
  /**
   * Wi-Fi mode (if wireless).
   */
  wifi_mode: null | WifiMode;
}
/**
 * Network operations available on the installed platform.
 */
export interface NetworkCapabilities {
  /**
   * High-level AP operating mode for UI decision-making.
   */
  ap_mode: 'concurrent' | 'dedicated_card' | 'exclusive' | 'unavailable';
  /**
   * Architecture.
   */
  arch: string;
  /**
   * Whether interface configuration is supported.
   */
  can_configure_interfaces: boolean;
  /**
   * Whether Wi-Fi STA connection is supported.
   */
  can_connect_wifi: boolean;
  /**
   * Whether AP management is supported.
   */
  can_manage_ap: boolean;
  /**
   * Whether Wi-Fi scanning is supported.
   */
  can_scan_wifi: boolean;
  /**
   * Whether NetworkManager is available.
   */
  network_manager_available: boolean;
  /**
   * NetworkManager version (if available).
   */
  network_manager_version: null | string;
  /**
   * Operating system type.
   */
  os: string;
  /**
   * Platform support level.
   */
  platform: 'full' | 'partial' | 'read_only' | 'unavailable';
  /**
   * Raw STA + AP concurrency support (diagnostics).
   */
  sta_ap_capability:
    | 'dual_card'
    | 'not_supported'
    | 'single_card_concurrent'
    | 'unknown';
  /**
   * List of wireless interfaces with their capabilities.
   */
  wireless_interfaces: WirelessInterfaceCapability[];
}
/**
 * Native capabilities of one wireless interface.
 */
export interface WirelessInterfaceCapability {
  /**
   * Current mode.
   */
  current_mode: null | WifiMode;
  /**
   * Name.
   */
  name: string;
  /**
   * Phy.
   */
  phy: string;
  /**
   * Supported bands.
   */
  supported_bands: WifiBand[];
  /**
   * Supported modes: "managed", "AP", "monitor", etc.
   */
  supported_modes: string[];
  /**
   * Whether this interface supports simultaneous STA + AP.
   */
  supports_sta_ap_concurrent: boolean;
}
/**
 * Selected wired interface and available alternatives.
 */
export interface WiredStatus {
  /**
   * All ethernet interfaces (for advanced users / interface picker).
   */
  all_interfaces: NetworkInterfaceSummary[];
  /**
   * Whether any wired interface was found.
   */
  available: boolean;
  /**
   * The selected best interface (if available).
   */
  interface: NetworkInterfaceSummary | null;
}
/**
 * A wireless scan and its platform diagnostic.
 */
export interface WifiScanResult {
  /**
   * Visible Wi-Fi access points. Can be empty even when status is `ready`.
   */
  access_points: WifiAccessPoint[];
  /**
   * Human-readable diagnostic hint for the frontend to display.
   */
  message: null | string;
  /**
   * Diagnostic status describing whether scan support is currently usable.
   */
  status:
    | 'failed'
    | 'permission_required'
    | 'platform_restricted'
    | 'ready'
    | 'unsupported_context';
}
/**
 * Visible access point reported during a wireless scan.
 */
export interface WifiAccessPoint {
  /**
   * Wireless frequency band.
   */
  band: '2.4ghz' | '5ghz' | '6ghz' | 'unknown';
  /**
   * BSSID (MAC of AP).
   */
  bssid: string;
  /**
   * Channel number.
   */
  channel: number;
  /**
   * Frequency in MHz.
   */
  frequency: number;
  /**
   * Whether this AP is currently connected.
   */
  is_connected: boolean;
  /**
   * Maximum bit rate in Kbps.
   */
  max_bitrate_kbps: null | number;
  /**
   * Security reported for the association.
   */
  security:
    | 'OPEN'
    | 'UNKNOWN'
    | 'WEP'
    | 'WPA2_ENTERPRISE'
    | 'WPA2_PSK'
    | 'WPA3_SAE'
    | 'WPA_ENTERPRISE'
    | 'WPA_PSK';
  /**
   * Signal strength in dBm.
   */
  signal_dbm: number;
  /**
   * Signal quality percentage [0-100].
   */
  signal_quality: number;
  /**
   * SSID (may be empty for hidden networks).
   */
  ssid: string;
}
/**
 * Current station association and network observations.
 */
export interface WifiStaStatus {
  /**
   * Band.
   */
  band: null | WifiBand;
  /**
   * Bssid.
   */
  bssid: null | string;
  /**
   * Channel.
   */
  channel: null | number;
  /**
   * Connected.
   */
  connected: boolean;
  /**
   * Connected duration in seconds.
   */
  connected_secs: DecimalU64 | null;
  /**
   * Dns.
   */
  dns: string[];
  /**
   * Frequency.
   */
  frequency: null | number;
  /**
   * Gateway.
   */
  gateway: null | string;
  /**
   * Interface name.
   */
  interface_name: null | string;
  /**
   * Ip address.
   */
  ip_address: null | string;
  /**
   * Security.
   */
  security: null | WifiSecurity;
  /**
   * Signal dbm.
   */
  signal_dbm: null | number;
  /**
   * Signal quality.
   */
  signal_quality: null | number;
  /**
   * Speed mbps.
   */
  speed_mbps: null | number;
  /**
   * Ssid.
   */
  ssid: null | string;
}
/**
 * Management access and access-point effects of the requested association.
 */
export interface WifiConnectPreflight {
  /**
   * Whether the AP can be automatically restored on a virtual interface after
   * the STA connection succeeds (probe detected concurrent STA+AP support).
   */
  ap_can_restore: boolean;
  /**
   * Whether the AP hotspot is currently active and will be stopped to free the interface.
   */
  ap_will_stop: boolean;
  /**
   * Whether the current management connection (the one serving this Web UI) will be lost.
   * True when the user is connected via the AP hotspot and the AP will be stopped.
   */
  connection_will_be_lost: boolean;
  /**
   * Target SSID the user wants to connect to.
   */
  ssid: string;
  /**
   * Human-readable warnings for the frontend to display.
   */
  warnings: string[];
}
/**
 * A saved association profile without its credential.
 */
export interface SavedWifiConnection {
  /**
   * Whether NetworkManager will auto-connect to this network.
   */
  autoconnect: boolean;
  /**
   * IPv4 configuration (DHCP/Static/Disabled) saved in the profile.
   */
  ip_config:
    | {
        /**
         * Optional DNS servers.
         */
        dns: null | string[];
        /**
         * Optional default gateway.
         */
        gateway: null | string;
        /**
         * Address configured for the interface.
         */
        ip_address: string;
        method: 'static';
        /**
         * Configured prefix length.
         */
        prefix_length: number;
        /**
         * Saved DNS search list.
         */
        search_domains?: null | string[];
      }
    | {
        /**
         * Saved DNS servers.
         */
        dns?: null | string[];
        method: 'dhcp';
        /**
         * Saved DNS search list.
         */
        search_domains?: null | string[];
      }
    | {
        method: 'disabled';
      };
  /**
   * Whether this connection is currently active.
   */
  is_active: boolean;
  /**
   * Unix timestamp (seconds) of the last successful connection, if known.
   */
  last_connected: DecimalU64 | null;
  /**
   * Security reported for the association.
   */
  security:
    | 'OPEN'
    | 'UNKNOWN'
    | 'WEP'
    | 'WPA2_ENTERPRISE'
    | 'WPA2_PSK'
    | 'WPA3_SAE'
    | 'WPA_ENTERPRISE'
    | 'WPA_PSK';
  /**
   * SSID of the saved network.
   */
  ssid: string;
  /**
   * NetworkManager connection UUID (stable identifier).
   */
  uuid: string;
}
/**
 * Current access-point state and station recovery status.
 */
export interface ApStatus {
  /**
   * Active.
   */
  active: boolean;
  /**
   * High-level AP operating mode.
   */
  ap_mode: 'concurrent' | 'dedicated_card' | 'exclusive' | 'unavailable';
  /**
   * Band.
   */
  band: null | WifiBand;
  /**
   * Channel.
   */
  channel: null | number;
  /**
   * Number of connected clients.
   */
  connected_clients: null | number;
  /**
   * Frequency.
   */
  frequency: null | number;
  /**
   * Interface name.
   */
  interface_name: null | string;
  /**
   * IP address of the AP interface.
   */
  ip_address: null | string;
  /**
   * Subnet mask prefix length.
   */
  prefix_length: null | number;
  /**
   * Security.
   */
  security: null | WifiSecurity;
  /**
   * Ssid.
   */
  ssid: null | string;
  /**
   * Set to `true` if a previous `stop_ap` failed to restore the STA connection.
   * The frontend should prompt the user to restart the network or reboot.
   */
  sta_restore_failed?: boolean;
  /**
   * Whether starting the AP will disconnect the current Wi-Fi STA connection.
   */
  sta_will_disconnect: boolean;
}
