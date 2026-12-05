import type { AuthLoginRequest } from '#/api/generated/auth-login-request';
import type { AuthLoginView } from '#/api/generated/auth-login-view';
import type { AuthPasswordRequest } from '#/api/generated/auth-password-request';
import type { AuthPasswordView } from '#/api/generated/auth-password-view';

import { requestClient } from '#/api/request';

export async function loginApi(data: AuthLoginRequest) {
  return requestClient.post<AuthLoginView>('/auth/login', data);
}

/** Revoke the current session before clearing local state. */
export async function logoutApi() {
  return requestClient.post<boolean>('/auth/logout');
}

/** A successful password change invalidates previous sessions. */
export async function changePasswordApi(
  oldPassword: string,
  newPassword: string,
) {
  const body: AuthPasswordRequest = {
    old_password: oldPassword,
    new_password: newPassword,
  };
  return requestClient.put<AuthPasswordView>('/auth/password', body);
}
