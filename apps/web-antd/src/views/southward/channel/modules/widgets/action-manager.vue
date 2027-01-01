<script lang="ts" setup>
import type { IdType } from '@vben/types';

import type { ActionGridRow } from '../schemas/table-columns';

import type { OnActionClickParams, VxeGridProps } from '#/adapter/vxe-table';
import type { ActionInfo } from '#/api/core/action-configuration';
import type { DynamicSchemas } from '#/shared/dynamic-schema';

import { nextTick, ref } from 'vue';

import { Page, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';

import { Button, message } from 'ant-design-vue';

import { gridPageTotal } from '#/adapter/page-total';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  fetchActionPage,
  reviewBatchDeleteAction,
  reviewClearActionByDevice,
  reviewCreateAction,
  reviewDeleteAction,
  reviewUpdateAction,
} from '#/api/core/action';
import { actionCreateRequest } from '#/api/core/action-configuration';
import { importActionPreview, reviewImportAction } from '#/api/core/device';
import { fetchDriverSchemasById } from '#/api/core/driver';

import { tr } from '../../../commissioning/workspace';
import { actionSearchFormSchema } from '../schemas/search-form';
import { useActionColumns } from '../schemas/table-columns';
import ActionForm from './action-form.vue';
import { useGridEdits } from './edits';

defineOptions({ name: 'ActionManager' });

const edit = useGridEdits();
const { handleRequest } = useRequestHandler();
const restriction = ref<DynamicSchemas['control_restriction'] | null>(null);
let generation = 0;

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: ActionForm,
});

const [Modal, modalApi] = useVbenModal({
  class: 'w-[1280px] max-w-[calc(100vw-2rem)]',
  destroyOnClose: true,
  footer: false,
  onCancel() {
    modalApi.close();
  },
  onOpenChange: async (isOpen: boolean) => {
    const cycle = ++generation;
    restriction.value = null;
    if (!isOpen) {
      edit.clear();
      return;
    }
    await nextTick();
    if (cycle !== generation) return;
    const { driverId } = modalApi.getData<{ driverId: IdType }>();
    await Promise.all([
      gridApi.query(),
      handleRequest(
        () => fetchDriverSchemasById(driverId),
        (schemas: DynamicSchemas) => {
          if (generation === cycle)
            restriction.value = schemas.control_restriction;
        },
      ),
    ]);
  },
});

const gridOptions: VxeGridProps<ActionGridRow> = {
  checkboxConfig: {
    highlight: true,
  },
  columns: useActionColumns(onActionClick),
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
            fetchActionPage({
              page: String(page.currentPage),
              page_size: String(page.pageSize),
              device_id: deviceId,
              sort_by: sort.field || undefined,
              sort_order:
                sort.order === 'asc' || sort.order === 'desc'
                  ? sort.order
                  : undefined,
              name: formValues?.name,
              command: formValues?.command,
            }),
        );
        const records = result.records.map(({ id, name, command, inputs }) => ({
          id,
          name,
          command,
          inputCount: inputs.length,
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
    schema: actionSearchFormSchema,
    showCollapseButton: true,
    submitOnEnter: false,
  },
  gridOptions,
});

function onActionClick({ code, row }: OnActionClickParams<ActionGridRow>) {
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
        name: `${deviceName} ${$t('page.southward.action.title')}`,
      }),
    })
    .open();
};

const handleEdit = (row: ActionGridRow) => {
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
      title: $t('common.editWithName', { name: row.name }),
    })
    .open();
};

const handleDelete = async (row: ActionGridRow) => {
  const original = edit.current.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  if (
    await edit.stage({
      original: [original],
      title: tr('editRemove', { name: row.name }),
      prepare: (q) => reviewDeleteAction(q, row.id),
    })
  ) {
    await gridApi.query();
  }
};

const handleBatchDelete = async () => {
  const records = gridApi.getCheckboxRecords() as ActionGridRow[];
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
      prepare: (q) => reviewBatchDeleteAction(q, ids),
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
    kind: tr('editEntity.actions'),
  });
  if (
    await edit.stage({
      original: [original],
      title,
      prepare: (q) => reviewClearActionByDevice(q, info.deviceId),
    })
  )
    await gridApi.query();
};

const handleFormSubmit = async (
  type: FormOpenType,
  id: IdType,
  values: ActionInfo,
) => {
  const payload = actionCreateRequest(values);
  const original = edit.editing.value;
  if (!original) {
    message.warning(tr('draftLost'));
    return;
  }
  const create = type === FormOpenType.CREATE;
  const result = await edit.stage({
    original: [original],
    title: tr(create ? 'editAdd' : 'editReplace', { name: payload.name }),
    prepare: (q) =>
      create
        ? reviewCreateAction(q, payload)
        : reviewUpdateAction(q, { ...payload, id: Number(id) }),
  });
  if (result) {
    formDrawerApi.close();
    await gridApi.query();
  }
};
function selectWorkbook() {
  const { deviceId } = modalApi.getData<{ deviceId: IdType }>();
  edit.workbook({
    title: $t('page.southward.action.importTitle'),
    preview: (file) => importActionPreview(deviceId, file),
    review: (query, file) => reviewImportAction(query, deviceId, file),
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
        <template #toolbar-tools>
          <span v-if="restriction" role="status">
            {{
              $t(
                restriction === 'read_only'
                  ? 'page.southward.action.readOnly'
                  : 'page.southward.action.pointsOnly',
              )
            }}
          </span>
          <Button
            data-testid="import-action-list"
            :disabled="restriction !== undefined"
            :loading="edit.importing.value"
            :aria-label="$t('page.southward.action.importTitle')"
            @click="selectWorkbook"
          >
            <i class="vxe-icon-upload" aria-hidden="true"></i>
            {{ $t('page.southward.action.importTitle') }}
          </Button>
        </template>
        <template #toolbar-actions>
          <Button
            class="mr-2"
            type="primary"
            :disabled="restriction !== undefined"
            @click="handleCreate"
          >
            <span>{{
              `${$t('common.createWithName', { name: $t('page.southward.action.title') })}`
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
