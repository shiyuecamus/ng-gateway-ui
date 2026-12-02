import type { VxeTableGridOptions } from '@vben/plugins/vxe-table';

import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { UserPageRecord } from '#/api/generated/user-page-view';

import { $t } from '@vben/locales';

// Vxe enumerates nested column keys, so its row type only includes visible fields.
export type UserGridRow = Pick<
  UserPageRecord,
  'created_at' | 'email' | 'id' | 'nickname' | 'phone' | 'status' | 'username'
>;

/**
 * Table columns configuration for tenant package list
 */
export function useColumns(
  onActionClick: OnActionClickFn<UserGridRow>,
): VxeTableGridOptions<UserGridRow>['columns'] {
  return [
    {
      field: 'username',
      title: $t('page.system.user.username'),
    },
    {
      field: 'nickname',
      title: $t('page.system.user.nickname'),
    },
    {
      field: 'email',
      title: $t('page.system.user.email'),
    },
    {
      field: 'phone',
      title: $t('page.system.user.phone'),
    },
    {
      field: 'status',
      title: $t('common.status.title'),
      slots: { default: 'status' },
    },
    {
      field: 'created_at',
      formatter: 'formatDateTime',
      title: $t('common.baseInfo.createdAt'),
    },
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'name',
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          {
            code: 'resetPassword',
            'aria-label': $t('page.system.user.resetPassword'),
            icon: 'lucide:key',
            tooltip: $t('page.system.user.resetPassword'),
          },
          {
            code: 'assignRole',
            'aria-label': $t('page.system.user.assignRole'),
            icon: 'lucide:users',
            tooltip: $t('page.system.user.assignRole'),
          },
          {
            code: 'edit',
            'aria-label': $t('common.edit'),
            icon: 'lucide:edit',
            tooltip: $t('common.edit'),
          },
          {
            code: 'delete',
            'aria-label': $t('common.delete'),
            icon: 'lucide:trash-2',
            tooltip: $t('common.delete'),
            danger: true,
          },
        ],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('common.actions'),
      width: 200,
    },
  ];
}
