<script lang="ts" setup>
import type { IdType, PointInfo } from '@vben/types';

import type { PointGridRow } from '../schemas/table-columns';

import type { OnActionClickParams, VxeGridProps } from '#/adapter/vxe-table';
import type { PointDetailView } from '#/api/generated/point-detail-view';
import type { PointUpdateRequest } from '#/api/generated/point-update-request';

import { nextTick } from 'vue';

import { Page, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { $t } from '@vben/locales';
import { isEqual } from '@vben/utils';

import { Button, message, Popover } from 'ant-design-vue';

import { gridPageTotal } from '#/adapter/page-total';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { importPointPreview, reviewImportPoint } from '#/api/core/device';
import {
  fetchPointPage,
  reviewBatchDeletePoint,
  reviewClearPointByDevice,
  reviewCreatePoint,
  reviewDeletePoint,
  reviewUpdatePoint,
} from '#/api/core/point';

import { pointIdentity, tr } from '../../../commissioning/workspace';
import { pointSearchFormSchema } from '../schemas/search-form';
import { usePointColumns } from '../schemas/table-columns';
import { useGridEdits } from './edits';
import PointForm from './point-form.vue';

defineOptions({ name: 'PointManager' });

const bindingStyle =
  'max-h-64 max-w-lg overflow-auto whitespace-pre-wrap break-all';

const edit = useGridEdits();

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: PointForm,
});

const [Modal, modalApi] = useVbenModal({
  class: 'w-[1280px] max-w-[calc(100vw-2rem)]',
  destroyOnClose: true,
  footer: false,
  onCancel() {
    modalApi.close();
  },
  onOpenChange: async (isOpen: boolean) => {
    if (!isOpen) {
      edit.clear();
      return;
    }
    await nextTick();
    await gridApi.query();
  },
});

const gridOptions: VxeGridProps<PointGridRow> = {
  checkboxConfig: {
    highlight: true,
  },
  columns: usePointColumns(onActionClick),
  exportConfig: {},
  height: 'auto',
  keepSource: true,
  proxyConfig: {
    autoLoad: false,
    response: {
      result: 'records',
      total: 'total',
      list: 'records',
    },
    ajax: {
      query: async ({ page, sort }, formValues) => {
        const { deviceId } = modalApi.getData<{ deviceId: IdType }>();
        const { total, ...result } = await edit.snapshot(
          modalApi.getData<{ channelId: IdType }>().channelId,
          () =>
            fetchPointPage({
              page: String(page.currentPage),
              page_size: String(page.pageSize),
              device_id: deviceId,
              sort_by: sort.field || undefined,
              sort_order:
                sort.order === 'asc' || sort.order === 'desc'
                  ? sort.order
                  : undefined,
              name: formValues?.name,
              key: formValues?.key,
              type: formValues?.type,
              data_type: formValues?.dataType,
              access_mode: formValues?.accessMode,
            }),
        );
        const records: PointGridRow[] = result.records.map((row) => ({
          access_mode: row.access_mode,
          binding: JSON.stringify(row.driver_config, null, 2),
          caption: pointIdentity(row),
          data_type: row.data_type,
          id: row.id,
          key: row.key,
          name: row.name,
          type: row.type,
        }));
        return { ...result, records, total: gridPageTotal(total) };
      },
    },
    sort: true,
  },
  sortConfig: {
    remote: true,
  },
  toolbarConfig: {
    custom: true,
    export: false,
    import: false,
    refresh: true,
    zoom: true,
  },
};

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    collapsed: true,
    schema: pointSearchFormSchema,
    showCollapseButton: true,
    submitOnEnter: false,
  },
  gridOptions,
});

function onActionClick({ code, row }: OnActionClickParams<PointGridRow>) {
  switch (code) {
    case 'delete': {
      handleDelete(row);
      break;
    }
    case 'edit': {
      handleEdit(row);
      break;
    }
    default: {
      break;
    }
  }
}

const handleCreate = () => {
  if (!edit.begin()) {
    message.warning(tr('draftLost'));
    return;
  }
  const { deviceId, driverId, deviceName } = modalApi.getData<{
    deviceId: IdType;
    deviceName: string;
    driverId: IdType;
  }>();

  formDrawerApi
    .setData({
      type: FormOpenType.CREATE,
      deviceId,
      driverId,
    })
    .setState({
      title: $t('common.createWithName', {
        name: `${deviceName} ${$t('page.southward.point.title')}`,
      }),
    })
    .open();
};

const handleEdit = (row: PointGridRow) => {
  if (!edit.begin()) {
    message.warning(tr('draftLost'));
    return;
  }
  const { deviceId, driverId } = modalApi.getData<{
    deviceId: IdType;
    driverId: IdType;
  }>();

  formDrawerApi
    .setData({
      type: FormOpenType.EDIT,
      id: row.id,
      deviceId,
      driverId,
    })
    .setState({
      title: $t('common.editWithName', { name: row.caption }),
    })
    .open();
};

const handleDelete = async (row: PointGridRow) => {
  const original = edit.current.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  if (
    await edit.stage({
      original: [original],
      title: tr('editRemove', { name: row.caption }),
      fields: [
        {
          name: tr('pointBinding'),
          before: row.binding,
          after: tr('notSet'),
        },
      ],
      prepare: (q) => reviewDeletePoint(q, row.id),
    })
  ) {
    await gridApi.query();
  }
};

const handleBatchDelete = async () => {
  const records = gridApi.getCheckboxRecords() as PointGridRow[];
  if (records.length === 0) {
    message.warning($t('common.action.selectData'));
    return;
  }
  const original = edit.current.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  const ids = records.map((row) => row.id);
  if (
    await edit.stage({
      original: [original],
      title: tr('editBulk', { count: ids.length }),
      fields: records.map((row) => ({
        name: row.caption,
        before: row.binding,
        after: tr('notSet'),
      })),
      prepare: (q) => reviewBatchDeletePoint(q, ids),
    })
  )
    await gridApi.query();
};

const handleClear = async () => {
  const original = edit.current.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  const info = modalApi.getData<{ deviceId: IdType; deviceName?: string }>();
  const title = tr('editClear', {
    name: info.deviceName ?? String(info.deviceId),
    kind: tr('editEntity.points'),
  });
  if (
    await edit.stage({
      original: [original],
      title,
      prepare: (q) => reviewClearPointByDevice(q, info.deviceId),
    })
  )
    await gridApi.query();
};

const handleFormSubmit = async (
  type: FormOpenType,
  id: IdType,
  values: PointInfo,
  loaded?: PointDetailView,
) => {
  const payload = {
    device_id: Number(values.deviceId),
    name: values.name,
    key: values.key,
    type: values.type,
    data_type: values.dataType,
    access_mode: values.accessMode,
    unit: values.unit ?? null,
    min_value: values.minValue ?? null,
    max_value: values.maxValue ?? null,
    transform_data_type: values.transformDataType ?? null,
    transform_scale: values.transformScale ?? null,
    transform_offset: values.transformOffset ?? null,
    transform_negate: values.transformNegate ?? false,
    driver_config: values.driverConfig,
  };
  const original = edit.editing.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  const create = type === FormOpenType.CREATE;
  if (!create && loaded?.id !== Number(id)) {
    message.warning(tr('draftLost'));
    return;
  }
  const proposed: Exclude<PointUpdateRequest, unknown[]> = {
    ...payload,
    id: Number(id),
  };
  const fields: Array<{ after: string; before: string; name: string }> = [];
  if (loaded && !create) {
    const optional = {
      unit: 'unit',
      min_value: 'minValue',
      max_value: 'maxValue',
      transform_data_type: 'logicalDataType',
      transform_scale: 'scale',
      transform_offset: 'transformOffset',
    } as const;
    const display = (v: unknown) =>
      v === null || v === undefined ? tr('notSet') : String(v);
    for (const key of Object.keys(optional) as Array<keyof typeof optional>) {
      if (Object.is(loaded[key], proposed[key])) {
        delete proposed[key];
      } else {
        fields.push({
          name: $t(`page.southward.point.${optional[key]}`),
          before: display(loaded[key]),
          after: display(proposed[key]),
        });
      }
    }
    if (!isEqual(loaded.driver_config, proposed.driver_config)) {
      fields.push({
        name: tr('pointBinding'),
        before: JSON.stringify(loaded.driver_config),
        after: JSON.stringify(proposed.driver_config),
      });
    }
    const fixed = {
      name: 'name',
      key: 'key',
      data_type: 'dataType',
      type: 'type',
      access_mode: 'accessMode',
      transform_negate: 'transformNegate',
    } as const;
    for (const key of Object.keys(fixed) as Array<keyof typeof fixed>) {
      if (!Object.is(loaded[key], proposed[key])) {
        fields.push({
          name: $t(`page.southward.point.${fixed[key]}`),
          before: display(loaded[key]),
          after: display(proposed[key]),
        });
      }
    }
  }
  const result = await edit.stage({
    original: [original],
    fields,
    title: tr(create ? 'editAdd' : 'editReplace', {
      name: create
        ? [payload.name, payload.key].join(' · ')
        : pointIdentity(proposed),
    }),
    prepare: (q) =>
      create ? reviewCreatePoint(q, payload) : reviewUpdatePoint(q, proposed),
  });
  if (result) {
    formDrawerApi.close();
    await gridApi.query();
  }
};
function selectWorkbook() {
  const { deviceId } = modalApi.getData<{ deviceId: IdType }>();
  edit.workbook({
    title: $t('page.southward.point.importTitle'),
    preview: (file) => importPointPreview(deviceId, file),
    review: (query, file) => reviewImportPoint(query, deviceId, file),
    refresh: async () => {
      await gridApi.query();
    },
  });
}
</script>

<template>
  <Modal>
    <Page auto-content-height>
      <Grid>
        <template #pointBinding="{ row }">
          <Popover :title="row.caption" trigger="click">
            <template #content>
              <pre :class="bindingStyle">{{ row.binding }}</pre>
            </template>
            <Button type="link" size="small" :aria-label="row.caption">
              {{ tr('pointBinding') }} #{{ row.id }}
            </Button>
          </Popover>
        </template>
        <template #toolbar-tools>
          <Button
            data-testid="import-point-list"
            :loading="edit.importing.value"
            :aria-label="$t('page.southward.point.importTitle')"
            @click="selectWorkbook"
          >
            <i class="vxe-icon-upload" aria-hidden="true"></i>
            {{ $t('page.southward.point.importTitle') }}
          </Button>
        </template>
        <template #toolbar-actions>
          <Button class="mr-2" type="primary" @click="handleCreate">
            <span>{{
              `${$t('common.createWithName', { name: $t('page.southward.point.title') })}`
            }}</span>
          </Button>
          <Button class="mr-2" danger @click="handleBatchDelete">
            <span>{{ $t('common.batchDelete') }}</span>
          </Button>
          <Button danger @click="handleClear">
            <span>{{ $t('common.clear') }}</span>
          </Button>
        </template>
      </Grid>
    </Page>
    <FormDrawer @submit="handleFormSubmit" />
  </Modal>
</template>
