import type { VxeTableGridOptions } from '@vben/plugins/vxe-table';

import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { AppPageRecord } from '#/api/generated/app-page-view';

import { $t } from '@vben/locales';

/** Generated application fields used by this grid and its row actions. */
export type AppGridRow = Pick<
  AppPageRecord,
  | 'activation_error'
  | 'applied_revision'
  | 'configuration_state'
  | 'connection_state'
  | 'created_at'
  | 'desired_revision'
  | 'id'
  | 'name'
  | 'plugin_type'
  | 'status'
  | 'updated_at'
>;

/**
 * Build VXE grid column definitions for northward apps.
 * @param onActionClick - Row action callback.
 */
export function useColumns(
  onActionClick: OnActionClickFn<AppGridRow>,
): VxeTableGridOptions<AppGridRow>['columns'] {
  return [
    {
      field: 'name',
      title: $t('page.northward.app.name'),
    },
    {
      field: 'plugin_type',
      title: $t('page.northward.app.plugin'),
    },
    {
      field: 'status',
      title: $t('common.status.title'),
      slots: { default: 'status' },
    },
    {
      field: 'connection_state',
      title: $t('ui.connectionState.title'),
      cellRender: {
        name: 'CellConnectionState',
      },
    },
    {
      field: 'configuration_state',
      title: $t('page.northward.app.configuration.title'),
      slots: { default: 'configurationState' },
      width: 200,
    },
    {
      field: 'created_at',
      formatter: 'formatDateTime',
      title: $t('common.baseInfo.createdAt'),
    },
    {
      field: 'updated_at',
      formatter: 'formatDateTime',
      title: $t('common.baseInfo.updatedAt'),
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
            code: 'subscription',
            icon: 'mdi:bell-outline',
            tooltip: $t('page.northward.app.subscription'),
          },
          {
            code: 'logLevel',
            icon: 'mdi:math-log',
            tooltip: $t('page.northward.app.logLevel'),
          },
          {
            code: 'observability',
            icon: 'mdi:chart-line',
            tooltip: 'Observability',
          },
          {
            code: 'exportPoints',
            icon: 'lucide:download',
            tooltip: $t('page.northward.app.exportPoints.action'),
          },
          {
            code: 'certificate',
            icon: 'lucide:shield-check',
            tooltip: $t('page.northward.app.certificate.action'),
          },
          {
            code: 'edit',
            icon: 'lucide:edit',
            tooltip: $t('common.edit'),
          },
          {
            code: 'delete',
            danger: true,
            icon: 'lucide:trash-2',
            tooltip: $t('common.delete'),
          },
        ],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('common.actions'),
      width: 260,
    },
  ];
}
