<script lang="ts" setup>
import type { DeviceInfo, IdType, Recordable } from '@vben/types';

import type { DeviceGridRow } from '../schemas/table-columns';

import type { OnActionClickParams, VxeGridProps } from '#/adapter/vxe-table';

import { nextTick } from 'vue';
import { useRouter } from 'vue-router';

import { Page, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { $t } from '@vben/locales';
import { CommonStatus } from '@vben/types';

import { Button, Dropdown, Menu, message, Switch } from 'ant-design-vue';

import { gridPageTotal } from '#/adapter/page-total';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  importChannelDevicesPointsPreview,
  importChannelDevicesPreview,
  reviewImportChannelDevices,
  reviewImportChannelDevicesPoints,
} from '#/api/core/channel';
import {
  fetchDevicePage,
  reviewBatchDeleteDevice,
  reviewChangeDeviceStatus,
  reviewClearDeviceByChannel,
  reviewCreateDevice,
  reviewDeleteDevice,
  reviewUpdateDevice,
} from '#/api/core/device';

import { family, tr } from '../../../commissioning/workspace';
import { deviceSearchFormSchema } from '../schemas/search-form';
import { useDeviceColumns } from '../schemas/table-columns';
import ActionManager from './action-manager.vue';
import { useGridEdits } from './edits';
import PointManager from './point-manager.vue';
import SubDeviceForm from './sub-device-form.vue';

type ImportType = 'device' | 'device-points';

defineOptions({ name: 'SubDeviceModal' });

const edit = useGridEdits();
const router = useRouter();

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: SubDeviceForm,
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

const gridOptions: VxeGridProps<DeviceGridRow> = {
  checkboxConfig: {
    highlight: true,
  },
  columns: useDeviceColumns(
    onActionClick,
    () => !!family(modalApi.getData<{ driverType: string }>()?.driverType),
  ),
  exportConfig: {},
  height: 'auto', // 如果设置为 auto，则必须确保存在父节点且不允许存在相邻元素，否则会出现高度闪动问题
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
        const { channelId } = modalApi.getData<{ channelId: IdType }>();
        const { total, ...result } = await edit.snapshot(
          modalApi.getData<{ channelId: IdType }>().channelId,
          () =>
            fetchDevicePage({
              page: String(page.currentPage),
              page_size: String(page.pageSize),
              channel_id: channelId,
              sort_by: sort.field || undefined,
              sort_order:
                sort.order === 'asc' || sort.order === 'desc'
                  ? sort.order
                  : undefined,
              device_name: formValues?.deviceName,
              device_type: formValues?.deviceType,
            }),
        );
        const records: DeviceGridRow[] = result.records;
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
    refresh: true,
    zoom: true,
    export: false,
    import: false,
  },
};

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    collapsed: true,
    schema: deviceSearchFormSchema,
    showCollapseButton: true,
    submitOnEnter: false,
  },
  gridOptions,
});

function handleOpenImport(type: ImportType) {
  const { channelId } = modalApi.getData<{ channelId: IdType }>();
  const combined = type === 'device-points';
  edit.workbook({
    title: combined
      ? $t('page.southward.channel.importDevicePoints')
      : $t('page.southward.device.importTitle'),
    preview: (file) =>
      combined
        ? importChannelDevicesPointsPreview(channelId, file)
        : importChannelDevicesPreview(channelId, file),
    review: (query, file) =>
      combined
        ? reviewImportChannelDevicesPoints(query, channelId, file)
        : reviewImportChannelDevices(query, channelId, file),
    refresh: async () => {
      await gridApi.query();
    },
  });
}

const [PointModal, pointModalApi] = useVbenModal({
  connectedComponent: PointManager,
});

const [ActionModal, actionModalApi] = useVbenModal({
  connectedComponent: ActionManager,
});

function onActionClick({ code, row }: OnActionClickParams<DeviceGridRow>) {
  switch (code) {
    case 'actionManagement': {
      handleActionManagement(row);
      break;
    }
    case 'commission': {
      const { channelId } = modalApi.getData<{ channelId: IdType }>();
      modalApi.close();
      void router.push({
        path: '/southward/commissioning',
        query: { channel_id: String(channelId), device_id: String(row.id) },
      });
      break;
    }
    case 'delete': {
      handleDelete(row);
      break;
    }
    case 'edit': {
      handleEdit(row);
      break;
    }
    case 'pointManagement': {
      handlePointManagement(row);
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
  const { channelId, driverId } = modalApi.getData<{
    channelId: IdType;
    driverId: IdType;
  }>();

  formDrawerApi
    .setData({
      type: FormOpenType.CREATE,
      channelId,
      driverId,
    })
    .setState({
      title: $t('common.createWithName', {
        name: $t('page.southward.device.title'),
      }),
    })
    .open();
};

const handleEdit = (row: DeviceGridRow) => {
  if (!edit.begin()) {
    message.warning(tr('draftLost'));
    return;
  }
  const { channelId, driverId } = modalApi.getData<{
    channelId: IdType;
    driverId: IdType;
  }>();

  formDrawerApi
    .setData({
      type: FormOpenType.EDIT,
      id: row.id,
      channelId,
      driverId,
    })
    .setState({
      title: $t('common.editWithName', { name: row.device_name }),
    })
    .open();
};

const handlePointManagement = (row: DeviceGridRow) => {
  const { driverId } = modalApi.getData<{ driverId: IdType }>();
  pointModalApi
    .setData({
      channelId: modalApi.getData<{ channelId: IdType }>().channelId,
      deviceId: row.id,
      driverId,
      deviceName: row.device_name,
    })
    .setState({
      title: `${row.device_name} - ${$t('page.southward.point.title')}`,
    })
    .open();
};

const handleActionManagement = (row: DeviceGridRow) => {
  const { driverId } = modalApi.getData<{ driverId: IdType }>();
  actionModalApi
    .setData({
      channelId: modalApi.getData<{ channelId: IdType }>().channelId,
      deviceId: row.id,
      driverId,
      deviceName: row.device_name,
    })
    .setState({
      title: `${row.device_name} - ${$t('page.southward.action.title')}`,
    })
    .open();
};

const handleDelete = async (row: DeviceGridRow) => {
  const original = edit.current.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  if (
    await edit.stage({
      original: [original],
      title: tr('editRemove', { name: row.device_name }),
      prepare: (q) => reviewDeleteDevice(q, row.id),
    })
  ) {
    await gridApi.query();
  }
};

const handleBatchDelete = async () => {
  const records = gridApi.getCheckboxRecords() as DeviceGridRow[];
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
      prepare: (q) => reviewBatchDeleteDevice(q, ids),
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
  const info = modalApi.getData<{ channelId: IdType; channelName?: string }>();
  const title = tr('editClear', {
    name: info.channelName ?? String(info.channelId),
    kind: tr('editEntity.devices'),
  });
  if (
    await edit.stage({
      original: [original],
      title,
      prepare: (q) => reviewClearDeviceByChannel(q, info.channelId),
    })
  )
    await gridApi.query();
};

const toggleStatus = async (row: DeviceGridRow) => {
  const original = edit.current.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  const status =
    row.status === CommonStatus.ENABLED
      ? CommonStatus.DISABLED
      : CommonStatus.ENABLED;
  if (
    await edit.stage({
      original: [original],
      title: tr('editToggle', { name: row.device_name }),
      prepare: (q) => reviewChangeDeviceStatus(q, row.id, status),
    })
  )
    await gridApi.query();
};

const handleFormSubmit = async (
  type: FormOpenType,
  id: IdType,
  values: Recordable<any>,
) => {
  const input = values as DeviceInfo;
  const payload = {
    channel_id: Number(input.channelId),
    device_name: input.deviceName,
    device_type: input.deviceType,
    driver_config: input.driverConfig,
  };
  const original = edit.editing.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  const create = type === FormOpenType.CREATE;
  const result = await edit.stage({
    original: [original],
    title: tr(create ? 'editAdd' : 'editReplace', {
      name: payload.device_name,
    }),
    prepare: (q) =>
      create
        ? reviewCreateDevice(q, payload)
        : reviewUpdateDevice(q, { ...payload, id: Number(id) }),
  });
  if (result) {
    formDrawerApi.close();
    await gridApi.query();
  }
};
</script>

<template>
  <Modal>
    <Page auto-content-height>
      <Grid>
        <template #status="{ row }">
          <Switch
            :checked="row.status === CommonStatus.ENABLED"
            @update:checked="toggleStatus(row)"
          />
        </template>
        <template #toolbar-tools>
          <Dropdown trigger="click">
            <!-- Keep spacing visually close to built-in VXE toolbar buttons -->
            <Button
              data-testid="import-device-list"
              :loading="edit.importing.value"
              :aria-label="tr('uploadWorkbook')"
              shape="circle"
            >
              <i class="vxe-icon-upload"></i>
            </Button>
            <template #overlay>
              <Menu @click="({ key }) => handleOpenImport(key as ImportType)">
                <Menu.Item key="device">
                  <template #icon>
                    <i class="vxe-icon-upload"></i>
                  </template>
                  {{ $t('page.southward.device.importTitle') }}
                </Menu.Item>
                <Menu.Item key="device-points">
                  <template #icon>
                    <i class="vxe-icon-upload"></i>
                  </template>
                  {{ $t('page.southward.channel.importDevicePoints') }}
                </Menu.Item>
              </Menu>
            </template>
          </Dropdown>
        </template>
        <template #toolbar-actions>
          <Button class="mr-2" type="primary" @click="handleCreate">
            <span>{{
              `${$t('common.createWithName', { name: $t('page.southward.device.title') })}`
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
    <PointModal />
    <ActionModal />
  </Modal>
</template>

<style scoped>
/* Adjust toolbar tools spacing only for this page's grid.
 * Keep the right margin as default and slightly reduce the left margin
 * so that the custom Dropdown and built-in VXE toolbar tools look balanced.
 */
:deep(.vxe-toolbar .vxe-tools--operate) {
  margin-left: 0.35rem;
}
</style>
