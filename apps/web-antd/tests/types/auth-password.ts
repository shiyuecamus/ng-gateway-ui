import type { AuthPasswordRequest } from '../../src/api/generated/auth-password-request';
import type { AuthPasswordView } from '../../src/api/generated/auth-password-view';

export const object: AuthPasswordRequest = {
  oldPassword: 'prior',
  newPassword: 'next',
};
export const tuple: AuthPasswordRequest = ['prior', 'next'];
// @ts-expect-error A partial password update is invalid.
export const missing: AuthPasswordRequest = ['prior'];
export const changed: AuthPasswordView = true;
