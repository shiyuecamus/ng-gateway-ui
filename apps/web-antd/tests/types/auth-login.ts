import type { AuthLoginRequest } from '../../src/api/generated/auth-login-request';
import type { AuthLoginView } from '../../src/api/generated/auth-login-view';

const id = 'a9cc24da-96dc-4bfa-94b4-66cc27e59c1b';
export const object: AuthLoginRequest = { request_id: id, password: null };
export const tuple: AuthLoginRequest = [id, 'operator', 'fixture'];
// @ts-expect-error The retired request identifier spelling is unknown.
export const obsolete: AuthLoginRequest = { requestId: id };

export function account(view: AuthLoginView): [string, boolean, string] {
  return [view.user_id, view.must_change_password, view.exp];
}
