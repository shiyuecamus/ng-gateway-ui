// Generated from the Rust management auth-ticket contract.

/**
 * One-time WebSocket subprotocol credentials.
 */
export interface AuthTicketView {
  /**
   * Ticket lifetime in milliseconds.
   */
  expires_in_ms: string;
  /**
   * Product subprotocol offered during upgrade.
   */
  protocol: string;
  /**
   * Per-upgrade proof offered alongside the product subprotocol.
   */
  ticket_protocol: string;
}
