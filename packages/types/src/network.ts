import type {
  ApStatus,
  Ipv4Config,
  NetworkCapabilities,
  NetworkInterfaceSummary,
  WifiScanResult,
} from './generated/network-view';

export type {
  ConfigureApRequest,
  ConfigureInterfaceRequest,
  IpConfigRequest as IpConfig,
  WifiConnectRequest,
  WifiDisconnectRequest,
} from './generated/network-request';
export type {
  ApStatus,
  IpAddressView,
  Ipv4Config,
  Ipv6Config,
  NetworkCapabilities,
  NetworkInterfaceDetail,
  NetworkInterfaceSummary,
  SavedWifiConnection,
  WifiAccessPoint,
  WifiBand,
  WifiConnectPreflight,
  WifiMode,
  WifiScanResult,
  WifiSecurity,
  WifiStaStatus,
  WiredStatus,
  WirelessInterfaceCapability,
} from './generated/network-view';

export type InterfaceKind = NetworkInterfaceSummary['kind'];
export type IpMethod = Ipv4Config['method'];
export type LinkState = NetworkInterfaceSummary['link_state'];
export type WifiScanStatus = WifiScanResult['status'];
export type StaApCapability = NetworkCapabilities['sta_ap_capability'];
export type ApMode = ApStatus['ap_mode'];
export type PlatformSupport = NetworkCapabilities['platform'];
