import type { CommonStatus, IdType, UserInfo } from '@vben/types';

import type { AuthProfileView } from '#/api/generated/auth-profile-view';
import type { UserPageRequest } from '#/api/generated/user-page-request';
import type { UserPageView } from '#/api/generated/user-page-view';

import { requestClient } from '#/api/request';
import { userAvatar } from '#/shared/branding';

export namespace UserApi {
  export const base = '/user';
  export const info = `${base}/userinfo`;
  export const page = `${base}/page`;
  export const deleteUser = (id: IdType) => `${base}/${id}`;
  export const getById = (id: IdType) => `${base}/detail/${id}`;
  export const changeStatus = `${base}/change-status`;
  export const resetPassword = `${base}/reset-password`;
}

/**
 * get user info
 */
export async function getUserInfoApi() {
  const profile = await requestClient.get<AuthProfileView>(UserApi.info);
  return {
    ...profile,
    avatar: userAvatar(profile.avatar),
    email: profile.email ?? undefined,
    phone: profile.phone ?? undefined,
  } satisfies Pick<AuthProfileView, 'must_change_password'> & UserInfo;
}

/**
 * fetch user page
 * @param params - User page params
 * @returns Promise with user page response
 */
export async function fetchUserPage(params: UserPageRequest) {
  return requestClient.get<UserPageView>(UserApi.page, { params });
}

/**
 * create user
 * @param data - User data
 * @returns Promise with create user response
 */
export async function createUser(data: CreateUserRequest) {
  return requestClient.post(UserApi.base, data);
}

/**
 * update user
 * @param data - User data
 * @returns Promise with update user response
 */
export async function updateUser(data: UpdateUserRequest) {
  return requestClient.put(UserApi.base, data);
}

/**
 * delete user
 * @param id - User ID
 * @returns Promise with delete response
 */
export async function deleteUser(id: IdType) {
  return requestClient.delete(UserApi.deleteUser(id));
}

/**
 * get user by id
 * @param id - User ID
 * @returns Promise with user response
 */
export async function getUserById(id: IdType) {
  return requestClient.get<UserInfo>(UserApi.getById(id));
}

/**
 * change user status
 * @param id - User ID
 * @param status - User status
 * @returns Promise with change status response
 */
export async function changeUserStatus(
  id: IdType,
  status: (typeof CommonStatus)[keyof typeof CommonStatus],
) {
  return requestClient.put(UserApi.changeStatus, {
    id,
    status,
  });
}

/**
 * reset user password
 * @param id - User ID
 * @param newPassword - User new password
 * @returns Promise with reset password response
 */
export async function resetUserPassword(id: IdType, newPassword: string) {
  return requestClient.put(UserApi.resetPassword, { id, newPassword });
}

/** Accepted create fields; presentation and authority fields never enter this request. */
export interface CreateUserRequest {
  username: string;
  password: string;
  nickname: string;
  phone?: string;
  email?: string;
}
/** A profile patch never changes login identity or role membership. */
export interface UpdateUserRequest {
  id: IdType;
  nickname: string;
  phone?: null | string;
  email?: null | string;
}
