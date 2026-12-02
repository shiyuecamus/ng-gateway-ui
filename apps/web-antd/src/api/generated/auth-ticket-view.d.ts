// Generated from the Rust management auth-ticket contract.

/**
 * One-time WebSocket subprotocol credentials.
 */
export interface AuthTicketView {
  /**
   * Ticket lifetime in milliseconds.
   */
  expiresInMs: number;
  /**
   * Product subprotocol offered during upgrade.
   */
  protocol: string;
  /**
   * Per-upgrade proof offered alongside the product subprotocol.
   */
  ticketProtocol: string;
}
