import type { AuthProfileRequest } from '../../src/api/generated/auth-profile-request';
import type { AuthProfileView } from '../../src/api/generated/auth-profile-view';

export const request: AuthProfileRequest = null;
export function restrictions(profile: AuthProfileView): [boolean, string[]] {
  return [profile.must_change_password, profile.roles.map(({ code }) => code)];
}
