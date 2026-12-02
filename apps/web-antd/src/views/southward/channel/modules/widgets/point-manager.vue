<script lang="ts" setup>
import type { IdType, PointInfo } from '@vben/types';

import type { PointGridRow } from '../schemas/table-columns';

import type { OnActionClickParams, VxeGridProps } from '#/adapter/vxe-table';

import { nextTick } from 'vue';

import { confirm, Page, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';
import { EntityType } from '@vben/types';

import { Button, message } from 'ant-design-vue';

import { gridPageTotal } from '#/adapter/page-total';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  batchDeletePoint,
  clearPointByDevice,
  createPoint,
  deletePoint,
  fetchPointPage,
  updatePoint,
} from '#/api/core';
import { importPointCommit, importPointPreview } from '#/api/core/device';
import { useImportFlow } from '#/shared/composables/use-import-flow';

import { pointSearchFormSchema } from '../schemas/search-form';
import { usePointColumns } from '../schemas/table-columns';
import PointForm from './point-form.vue';

defineOptions({ name: 'PointManager' });

const { handleRequest } = useRequestHandler();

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
    if (!isOpen) return;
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
    autoLoad: true,
    response: {
      result: 'records',
      total: 'total',
      list: 'records',
    },
    ajax: {
      query: async ({ page, sort }, formValues) => {
        const { deviceId } = modalApi.getData<{ deviceId: IdType }>();
        const { total, ...result } = await fetchPointPage({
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
        });
        const records: PointGridRow[] = result.records;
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
    import: true,
    refresh: true,
    zoom: true,
  },
  importConfig: {
    types: ['xlsx'],
    remote: true,
    importMethod: async ({ file }) => {
      const { deviceId } = modalApi.getData<{ deviceId: IdType }>();
      const { runImport } = useImportFlow({
        previewRequest: async (f: File) => importPointPreview(deviceId, f),
        commitRequest: async (f: File) => importPointCommit(deviceId, f),
      });
      await runImport(file as File, {
        title: $t('page.southward.point.importTitle') as string,
        onDone: async () => {
          await gridApi.query();
        },
      });
    },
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
      title: $t('common.editWithName', { name: row.name }),
    })
    .open();
};

const handleDelete = async (row: PointGridRow) => {
  confirm({
    content: $t('common.action.deleteConfirm', {
      entityType: $t(`entity.${EntityType.POINT.toLowerCase()}`),
      name: row.name,
    }),
    icon: 'warning',
    title: $t('common.tips'),
  })
    .then(async () => {
      await handleRequest(
        () => deletePoint(row.id),
        async () => {
          message.success(
            $t('common.action.deleteSuccessWithName', { name: row.name }),
          );
        },
      );
      await gridApi.query();
    })
    .catch(() => {});
};

const handleBatchDelete = async () => {
  const records = gridApi.getCheckboxRecords() as PointGridRow[];
  if (records.length === 0) {
    message.warning($t('common.action.selectData') as string);
    return;
  }
  confirm({
    content: $t('common.action.pointBatchDeleteConfirm', {
      count: records.length,
    }) as string,
    icon: 'warning',
    title: $t('common.tips'),
  })
    .then(async () => {
      const ids = records.map((item) => item.id) as IdType[];
      await handleRequest(
        () => batchDeletePoint(ids),
        async () => {
          message.success($t('common.action.deleteSuccess') as string);
        },
      );
      await gridApi.query();
    })
    .catch(() => {});
};

const handleClear = async () => {
  const { deviceId, deviceName } = modalApi.getData<{
    deviceId: IdType;
    deviceName: string;
  }>();
  confirm({
    content: $t('common.action.pointClearConfirm', {
      name: deviceName,
    }) as string,
    icon: 'warning',
    title: $t('common.tips'),
  })
    .then(async () => {
      await handleRequest(
        () => clearPointByDevice(deviceId),
        async () => {
          message.success($t('common.action.deleteSuccess') as string);
        },
      );
      await gridApi.query();
    })
    .catch(() => {});
};

const handleFormSubmit = async (
  type: FormOpenType,
  id: IdType,
  values: PointInfo,
) => {
  const payload = { ...values } as PointInfo;
  await (type === FormOpenType.CREATE
    ? handleRequest(
        () => createPoint(payload),
        async () => {
          formDrawerApi.close();
          message.success($t('common.action.createSuccess'));
          await gridApi.query();
        },
      )
    : handleRequest(
        () =>
          updatePoint({
            id: Number(id),
            device_id: Number(payload.deviceId),
            name: payload.name,
            key: payload.key,
            type: payload.type,
            data_type: payload.dataType,
            access_mode: payload.accessMode,
            unit: payload.unit ?? null,
            min_value: payload.minValue ?? null,
            max_value: payload.maxValue ?? null,
            transform_data_type: payload.transformDataType ?? null,
            transform_scale: payload.transformScale ?? null,
            transform_offset: payload.transformOffset ?? null,
            transform_negate: payload.transformNegate ?? false,
            driver_config: payload.driverConfig,
          }),
        async () => {
          formDrawerApi.close();
          message.success($t('common.action.updateSuccess'));
          await gridApi.query();
        },
      ));
};
</script>

<template>
  <Modal>
    <Page auto-content-height>
      <Grid>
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
