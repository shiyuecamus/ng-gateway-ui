// Generated from the Rust management network contract.

export type NetworkRequest =
  | ConfigureApRequest
  | ConfigureInterfaceRequest
  | WifiConnectRequest
  | WifiDisconnectRequest;
/**
 * Apply an addressing mode to the selected interface.
 */
export type ConfigureInterfaceRequest =
  | [
      | {
          /**
           * Optional DNS servers.
           */
          dns?: null | string[];
          /**
           * Optional default gateway.
           */
          gateway?: null | string;
          /**
           * Configured interface address.
           */
          ip_address: string;
          method: 'static';
          /**
           * Prefix length for the static address.
           */
          prefix_length: number;
          /**
           * Optional DNS search list.
           */
          search_domains?: null | string[];
        }
      | {
          /**
           * Optional DNS servers.
           */
          dns?: null | string[];
          method: 'dhcp';
          /**
           * Optional DNS search list.
           */
          search_domains?: null | string[];
        }
      | {
          method: 'disabled';
        },
    ]
  | {
      /**
       * Requested address and DNS configuration.
       */
      ip_config:
        | {
            /**
             * Optional DNS servers.
             */
            dns?: null | string[];
            /**
             * Optional default gateway.
             */
            gateway?: null | string;
            /**
             * Configured interface address.
             */
            ip_address: string;
            method: 'static';
            /**
             * Prefix length for the static address.
             */
            prefix_length: number;
            /**
             * Optional DNS search list.
             */
            search_domains?: null | string[];
          }
        | {
            /**
             * Optional DNS servers.
             */
            dns?: null | string[];
            method: 'dhcp';
            /**
             * Optional DNS search list.
             */
            search_domains?: null | string[];
          }
        | {
            method: 'disabled';
          };
    };
/**
 * A wireless association request or its preflight.
 */
export type WifiConnectRequest =
  | [
      string,
      null | string,
      null | string,
      boolean | null,
      null | string,
      IpConfigRequest | null,
    ]
  | {
      /**
       * Optional access point identity.
       */
      bssid?: null | string;
      /**
       * Whether the selected network requires a directed probe.
       */
      hidden?: boolean | null;
      /**
       * Explicit wireless interface.
       */
      interface_name?: null | string;
      /**
       * Requested IP configuration, using DHCP when absent.
       */
      ip_config?: IpConfigRequest | null;
      /**
       * Optional credential for a protected network.
       */
      password?: null | string;
      /**
       * Requested wireless network.
       */
      ssid: string;
    };
/**
 * Configured addressing mode with its matching input fields.
 */
export type IpConfigRequest =
  | {
      /**
       * Optional DNS servers.
       */
      dns?: null | string[];
      /**
       * Optional default gateway.
       */
      gateway?: null | string;
      /**
       * Configured interface address.
       */
      ip_address: string;
      method: 'static';
      /**
       * Prefix length for the static address.
       */
      prefix_length: number;
      /**
       * Optional DNS search list.
       */
      search_domains?: null | string[];
    }
  | {
      /**
       * Optional DNS servers.
       */
      dns?: null | string[];
      method: 'dhcp';
      /**
       * Optional DNS search list.
       */
      search_domains?: null | string[];
    }
  | {
      method: 'disabled';
    };
/**
 * Retire an existing wireless association.
 */
export type WifiDisconnectRequest =
  | [null | string, boolean]
  | [null | string]
  | {
      /**
       * Keep the saved profile from automatically reconnecting.
       */
      disable_autoconnect?: boolean;
      /**
       * Explicit wireless interface.
       */
      interface_name?: null | string;
    };
/**
 * Partial configuration of the management access point.
 */
export type ConfigureApRequest =
  | [null | string, null | string, null | number, null | string, boolean | null]
  | {
      /**
       * Channel selection, with zero representing automatic selection.
       */
      channel?: null | number;
      /**
       * Optional regulatory country override.
       */
      country_code?: null | string;
      /**
       * New WPA2 credential when provided.
       */
      password?: null | string;
      /**
       * Restart the access point after applying the change.
       */
      restart?: boolean | null;
      /**
       * New network name when provided.
       */
      ssid?: null | string;
    };
