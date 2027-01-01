import type { VxeTableGridOptions } from '@vben/plugins/vxe-table';
import type { ChannelInfo } from '@vben/types';
import type { DeviceStatsSnapshot } from '@vben/types/metrics';

import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { ActionInfo } from '#/api/core/action-configuration';
import type { ActionDetailView } from '#/api/generated/action-detail-view';
import type { ChannelDetailView } from '#/api/generated/channel-detail-view';
import type { DeviceDetailView } from '#/api/generated/device-detail-view';
import type { PointDetailView } from '#/api/generated/point-detail-view';

import { $t } from '@vben/locales';
import { CollectionType } from '@vben/types';

import { family } from '../../../commissioning/workspace';
import {
  accessModeOptions,
  collectionTypeOptions,
  dataPointTypeOptions,
  dataTypeOptions,
  reportTypeOptions,
} from './options';

type ActionParameter = ActionInfo['inputs'][number];

/** Channel row and opaque configuration passed to the config viewer. */
export type ChannelGridRow = Pick<
  ChannelDetailView,
  | 'can_activate'
  | 'collection_type'
  | 'configuration'
  | 'connection_state'
  | 'driver_id'
  | 'driver_type'
  | 'engineering_publication'
  | 'id'
  | 'name'
  | 'period'
  | 'report_type'
  | 'runtime_driver_type'
  | 'status'
> & { driver_config: unknown };

/** Table columns for the numbered channel page. */
export function useChannelColumns(
  onActionClick: OnActionClickFn<ChannelGridRow>,
): VxeTableGridOptions<ChannelGridRow>['columns'] {
  return [
    { type: 'checkbox', width: 48 },
    {
      field: 'name',
      sortable: true,
      title: $t('page.southward.channel.name'),
    },
    {
      field: 'driver_type',
      title: $t('page.southward.channel.driverType'),
    },
    {
      field: 'collection_type',
      title: $t('page.southward.channel.collectionType.title'),
      cellRender: {
        name: 'CellTag',
        options: collectionTypeOptions(),
      },
    },
    {
      field: 'period',
      title: $t('page.southward.channel.period'),
      formatter: ({ row }) => {
        return row.period ? `${(row.period / 1000).toFixed(1)}s` : '-';
      },
    },
    {
      field: 'report_type',
      title: $t('page.southward.channel.reportType.title'),
      cellRender: {
        name: 'CellTag',
        options: reportTypeOptions(),
      },
    },
    {
      field: 'status',
      title: $t('common.status.title'),
      slots: { default: 'status' },
    },
    {
      field: 'configuration',
      title: $t('page.southward.channel.activation.title'),
      minWidth: 200,
      slots: { default: 'configuration' },
    },
    {
      field: 'connection_state',
      title: $t('ui.connectionState.title'),
      cellRender: {
        name: 'CellConnectionState',
      },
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
            code: 'configView',
            icon: 'mdi:eye-outline',
            tooltip: $t('page.southward.channel.configView'),
          },
          {
            code: 'certificate',
            icon: 'lucide:shield-check',
            show: (row: ChannelGridRow) =>
              row.runtime_driver_type?.toLowerCase() === 'opcua',
            tooltip: $t('page.southward.channel.certificate.action'),
          },
          {
            code: 'logLevel',
            icon: 'mdi:math-log',
            tooltip: $t('page.southward.channel.logLevel'),
          },
          {
            code: 'commission',
            'aria-label': $t('page.commissioning.title'),
            icon: 'lucide:network',
            show: (row: ChannelGridRow) => !!family(row.driver_type),
            tooltip: $t('page.commissioning.title'),
          },
          {
            code: 'mmsTls',
            icon: 'lucide:shield-check',
            show: (row: ChannelGridRow) =>
              row.runtime_driver_type === 'iec61850',
            tooltip: $t('page.southward.channel.mmsTls.title'),
          },
          {
            code: 'subDevice',
            icon: 'mdi:devices',
            tooltip: $t('page.southward.channel.subDevice'),
          },
          {
            code: 'observability',
            icon: 'mdi:chart-line',
            tooltip: $t('page.southward.channel.observability.title'),
          },
          {
            code: 'edit',
            icon: 'lucide:edit',
            tooltip: $t('common.edit'),
          },
          {
            code: 'delete',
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

export type DeviceGridRow = Pick<
  DeviceDetailView,
  'device_name' | 'device_type' | 'id' | 'status'
>;

export function useDeviceColumns(
  onActionClick: OnActionClickFn<DeviceGridRow>,
  canCommission: () => boolean,
): VxeTableGridOptions<DeviceGridRow>['columns'] {
  return [
    { type: 'checkbox', width: 44 },
    {
      field: 'device_name',
      sortable: true,
      title: $t('page.southward.device.name'),
    },
    { field: 'device_type', title: $t('page.southward.device.type') },
    {
      field: 'status',
      title: $t('common.status.title'),
      slots: { default: 'status' },
    },
    {
      align: 'right',
      cellRender: {
        attrs: { nameField: 'device_name', onClick: onActionClick },
        name: 'CellOperation',
        options: [
          {
            code: 'commission',
            icon: 'lucide:network',
            show: canCommission,
            'aria-label': $t('page.commissioning.title'),
            tooltip: $t('page.commissioning.title'),
          },
          {
            code: 'pointManagement',
            icon: 'lucide:database',
            tooltip: $t('page.southward.device.pointManagement'),
          },
          {
            code: 'actionManagement',
            icon: 'lucide:activity',
            tooltip: $t('page.southward.device.actionManagement'),
          },
          { code: 'edit', icon: 'lucide:edit', tooltip: $t('common.edit') },
          {
            code: 'delete',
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
      width: 180,
    },
  ];
}

export type PointGridRow = Pick<
  PointDetailView,
  'access_mode' | 'data_type' | 'id' | 'key' | 'name' | 'type'
> & { binding: string; caption: string };

export function usePointColumns(
  onActionClick: OnActionClickFn<PointGridRow>,
): VxeTableGridOptions<PointGridRow>['columns'] {
  return [
    { type: 'checkbox', width: 44 },
    {
      field: 'name',
      sortable: true,
      title: $t('page.southward.point.name'),
    },
    { field: 'key', title: $t('page.southward.point.key'), minWidth: 130 },
    {
      field: 'binding',
      slots: { default: 'pointBinding' },
      title: $t('page.commissioning.pointBinding'),
      minWidth: 130,
    },
    {
      field: 'type',
      title: $t('page.southward.point.type'),
      cellRender: {
        name: 'CellTag',
        options: dataPointTypeOptions(),
      },
    },
    {
      field: 'data_type',
      title: $t('page.southward.point.dataType'),
      cellRender: {
        name: 'CellTag',
        options: dataTypeOptions(),
      },
    },
    {
      field: 'access_mode',
      title: $t('page.southward.point.accessMode'),
      cellRender: {
        name: 'CellTag',
        options: accessModeOptions(),
      },
    },
    {
      align: 'right',
      cellRender: {
        attrs: { nameField: 'caption', onClick: onActionClick },
        name: 'CellOperation',
        options: [
          { code: 'edit', icon: 'lucide:edit', tooltip: $t('common.edit') },
          {
            code: 'delete',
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
      width: 160,
    },
  ];
}

export type ActionGridRow = Pick<
  ActionDetailView,
  'command' | 'id' | 'name'
> & {
  inputCount: number;
};

export function useActionColumns(
  onActionClick: OnActionClickFn<ActionGridRow>,
): VxeTableGridOptions<ActionGridRow>['columns'] {
  return [
    { type: 'checkbox', width: 44 },
    {
      field: 'name',
      sortable: true,
      title: $t('page.southward.action.name'),
    },
    { field: 'command', title: $t('page.southward.action.command') },
    {
      field: 'inputCount',
      title: $t('page.southward.action.parameter.count'),
    },
    {
      align: 'right',
      cellRender: {
        attrs: { nameField: 'name', onClick: onActionClick },
        name: 'CellOperation',
        options: [
          { code: 'edit', icon: 'lucide:edit', tooltip: $t('common.edit') },
          {
            code: 'delete',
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
      width: 160,
    },
  ];
}

export function useActionParameterColumns(
  onActionClick: OnActionClickFn<ActionParameter>,
): VxeTableGridOptions<ActionParameter>['columns'] {
  return [
    {
      field: 'name',
      title: $t('page.southward.action.parameter.name'),
    },
    {
      field: 'key',
      title: $t('page.southward.action.parameter.key'),
    },
    {
      field: 'dataType',
      title: $t('page.southward.action.parameter.dataType'),
      cellRender: {
        name: 'CellTag',
        options: dataTypeOptions(),
      },
    },
    {
      field: 'required',
      title: $t('page.southward.action.parameter.required'),
      cellRender: {
        name: 'CellTag',
        options: [
          { color: 'success', label: $t('common.yes'), value: true },
          { color: 'error', label: $t('common.no'), value: false },
        ],
      },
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
          { code: 'edit', icon: 'lucide:edit', tooltip: $t('common.edit') },
          {
            code: 'delete',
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
      width: 160,
    },
  ];
}

export function useDeviceObservabilityColumns(): VxeTableGridOptions<DeviceStatsSnapshot>['columns'] {
  return useDeviceObservabilityColumnsByType();
}

function metricTimestamp(value: string): string {
  const epoch = Number(value);
  return epoch > 0 && epoch <= 8.64e15 ? new Date(epoch).toLocaleString() : '-';
}

export function useDeviceObservabilityColumnsByType(
  collectionType: ChannelInfo['collectionType'] = (CollectionType as any)
    .Collection,
): VxeTableGridOptions<DeviceStatsSnapshot>['columns'] {
  const isReport = collectionType === (CollectionType as any).Report;

  type Columns = NonNullable<
    VxeTableGridOptions<DeviceStatsSnapshot>['columns']
  >;

  const base = [
    {
      field: 'device_name',
      title: $t('page.southward.channel.observability.table.device'),
      minWidth: 180,
    },
    {
      field: 'device_type',
      title: $t('page.southward.channel.observability.table.type'),
      minWidth: 140,
    },
  ] as Columns;

  const collectionCols = [
    {
      field: 'collect_success_total',
      title: $t('page.southward.channel.observability.table.ok'),
      width: 90,
    },
    {
      field: 'collect_fail_total',
      title: $t('page.southward.channel.observability.table.fail'),
      width: 90,
    },
    {
      field: 'collect_timeout_total',
      title: $t('page.southward.channel.observability.table.timeout'),
      width: 100,
    },
    {
      field: 'avg_collect_latency_ms',
      title: $t('page.southward.channel.observability.table.avgLatencyMs'),
      width: 140,
      formatter: ({ row }) =>
        Number(row.avg_collect_latency_ms ?? 0).toFixed(1),
    },
    {
      field: 'last_collect_latency_ms',
      title: $t('page.southward.channel.observability.table.lastLatencyMs'),
      width: 140,
      formatter: ({ row }) =>
        Number(row.last_collect_latency_ms ?? 0).toFixed(1),
    },
  ] as Columns;

  const reportCols = [
    {
      field: 'report_success_total',
      title: $t('page.southward.channel.observability.table.reportOk'),
      width: 110,
    },
    {
      field: 'report_dropped_total',
      title: $t('page.southward.channel.observability.table.reportDropped'),
      width: 110,
    },
    {
      field: 'report_fail_total',
      title: $t('page.southward.channel.observability.table.reportFail'),
      width: 110,
    },
    {
      field: 'last_report_ms',
      title: $t('page.southward.channel.observability.table.lastReport'),
      width: 170,
      formatter: ({ row }) => metricTimestamp(row.last_report_ms),
    },
  ] as Columns;

  const tail = [
    {
      field: 'last_activity_ms',
      title: $t('page.southward.channel.observability.table.lastActivity'),
      width: 170,
      formatter: ({ row }) => metricTimestamp(row.last_activity_ms),
    },
  ] as Columns;

  return [...base, ...(isReport ? reportCols : collectionCols), ...tail];
}
