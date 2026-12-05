import type { AuthTicketRequest } from '../../src/api/generated/auth-ticket-request';
import type { AuthTicketView } from '../../src/api/generated/auth-ticket-view';

export const object: AuthTicketRequest = { endpoint: 'metrics' };
export const tuple: AuthTicketRequest = ['monitor'];
// @ts-expect-error The WebSocket ticket endpoint is a closed choice.
export const other: AuthTicketRequest = { endpoint: 'logs' };

export function protocols(view: AuthTicketView): [string, string] {
  return [view.protocol, view.ticket_protocol];
}
