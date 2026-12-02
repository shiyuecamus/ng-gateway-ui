<script lang="ts" setup>
import type { VbenFormProps } from '@vben/common-ui';
import type { AppInfo, IdType, PluginInfo, Recordable } from '@vben/types';

import type { AppFormResult } from './modules/configuration';
import type { AppGridRow } from './modules/schemas/table-columns';

import type { OnActionClickParams, VxeGridProps } from '#/adapter/vxe-table';

import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';

import { confirm, Page, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';
import { CommonStatus, EntityType } from '@vben/types';

import { Button, message, Switch, Tag, Tooltip } from 'ant-design-vue';

import { gridPageTotal } from '#/adapter/page-total';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  changeAppStatus,
  createApp,
  deleteApp,
  downloadOpcuaServerPoints,
  fetchAllPlugins,
  fetchAppPage,
  getAppById,
  updateApp,
} from '#/api';

import { matchesFailedAppRevision } from './modules/configuration';
import { createSearchFormSchema, useColumns } from './modules/schemas';
import OpcuaServerCertificateModal from './modules/widgets/certificate.vue';
import AppForm from './modules/widgets/form.vue';
import AppLogLevelModal from './modules/widgets/log-level-modal.vue';
import SubscriptionDrawer from './modules/widgets/subscription.vue';

defineOptions({
  name: 'NorthwardAppPage',
});

interface SelectOption {
  /**
   * Option label text.
   */
  label: string;
  /**
   * Option underlying value.
   */
  value: IdType;
}

const { handleRequest } = useRequestHandler();
const router = useRouter();

const pluginRecords = ref<PluginInfo[]>([]);
const pluginOptions = reactive<SelectOption[]>([]);

/**
 * Initialize plugin dropdown options.
 */
async function loadPluginOptions() {
  await handleRequest(
    () => fetchAllPlugins(),
    (data) => {
      pluginRecords.value = data;
      pluginOptions.splice(
        0,
        pluginOptions.length,
        ...data.map<SelectOption>((plugin) => ({
          label: plugin.name,
          value: plugin.id,
        })),
      );
    },
  );
}

const formOptions: VbenFormProps = {
  collapsed: true,
  schema: createSearchFormSchema(pluginOptions),
  showCollapseButton: true,
  submitOnEnter: false,
};

const gridOptions: VxeGridProps<AppGridRow> = {
  checkboxConfig: {
    highlight: true,
    labelField: 'name',
  },
  columns: useColumns(onActionClick),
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
      query: async ({ page }, formValues) => {
        const result = await fetchAppPage({
          page: String(page.currentPage),
          page_size: String(page.pageSize),
          name: formValues.name,
          plugin_id: formValues.plugin_id,
          status: formValues.status,
          start_time: formValues.start_time,
          end_time: formValues.end_time,
        });
        return { ...result, total: gridPageTotal(result.total) };
      },
    },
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
  formOptions,
  gridOptions,
});

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: AppForm,
});

const [SubModal, subModalApi] = useVbenModal({
  connectedComponent: SubscriptionDrawer,
});

const [AppLogLevelModalRef, appLogLevelModalApi] = useVbenModal({
  connectedComponent: AppLogLevelModal,
});

const [CertificateModal, certificateModalApi] = useVbenModal({
  connectedComponent: OpcuaServerCertificateModal,
});

/**
 * Handle table action button clicks.
 * @param payload - Event payload.
 * @param payload.code - Action code.
 * @param payload.row - Target row.
 */
function onActionClick(payload: OnActionClickParams<AppGridRow>) {
  const { code, row } = payload;
  switch (code) {
    case 'certificate': {
      if (row.plugin_type !== 'opcua-server') {
        message.warning(
          $t('page.northward.app.exportPoints.unsupportedPluginType'),
        );
        break;
      }
      certificateModalApi
        .setData({ appId: row.id, appName: row.name })
        .setState({ title: $t('page.northward.app.certificate.title') })
        .open();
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
    case 'exportPoints': {
      handleExportPoints(row);
      break;
    }
    case 'logLevel': {
      appLogLevelModalApi
        .setData({ appId: row.id, appName: row.name })
        .setState({
          title: $t('page.northward.app.logLevelModal.titleWithName', {
            name: row.name,
          }),
        })
        .open();
      break;
    }
    case 'observability': {
      router.push(`/northward/app/${row.id}/observability`);
      break;
    }
    case 'subscription': {
      handleSubscription(row);
      break;
    }
    default: {
      break;
    }
  }
}

/**
 * Handle create button click.
 */
function handleCreate() {
  formDrawerApi
    .setData({
      type: FormOpenType.CREATE,
    })
    .setState({
      title: $t('common.createWithName', {
        name: $t('page.northward.app.title'),
      }),
    })
    .open();
}

/**
 * Handle edit button click.
 * @param row - Target app row.
 */
function handleEdit(row: AppGridRow) {
  formDrawerApi
    .setData({
      type: FormOpenType.EDIT,
      id: row.id,
    })
    .setState({
      title: $t('common.editWithName', {
        name: row.name,
      }),
    })
    .open();
}

function handleSubscription(row: AppGridRow) {
  subModalApi
    .setData({
      id: row.id,
      name: row.name,
    })
    .setState({
      title: $t('page.northward.app.subscription'),
    })
    .open();
}

async function handleSubscriptionSubmit() {
  await gridApi.query();
}

/**
 * Download materialized OPC UA Server points for an app.
 * @param row - Target app row.
 */
async function handleExportPoints(row: AppGridRow) {
  if (row.plugin_type !== 'opcua-server') {
    message.warning(
      $t('page.northward.app.exportPoints.unsupportedPluginType'),
    );
    return;
  }

  await handleRequest(
    () => downloadOpcuaServerPoints(row.id),
    ({ blob, filename }) => {
      downloadBlob(blob, filename);
      message.success($t('page.northward.app.exportPoints.success'));
    },
  );
}

/**
 * Trigger a browser download for a Blob without keeping object URLs around.
 * @param blob - Blob to download.
 * @param filename - Target file name.
 */
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'opcua-server-points.xlsx';
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Handle form submit event.
 * @param type - Form open type (create or edit).
 * @param id - App identifier (for edit mode).
 * @param values - Form values.
 */
async function handleFormSubmit(
  type: FormOpenType,
  id: IdType,
  values: Recordable<any>,
): Promise<AppFormResult> {
  const encoded = JSON.stringify({ id, ...values });
  const draft: AppInfo = JSON.parse(encoded);
  let outcome: AppFormResult = { kind: 'unconfirmed' };
  await (type === FormOpenType.CREATE
    ? handleRequest(
        () => createApp(draft),
        async () => {
          outcome = { kind: 'applied' };
          formDrawerApi.close();
          message.success($t('common.action.createSuccess'));
          await gridApi.query();
        },
        async () => {
          await gridApi.query();
        },
      )
    : handleRequest(
        () => updateApp(draft),
        async () => {
          outcome = { kind: 'applied' };
          formDrawerApi.close();
          message.success($t('common.action.updateSuccess'));
          await gridApi.query();
        },
        async (error) => {
          await gridApi.query();
          if (error?.response?.status === 409) return;
          const current = await handleRequest(() => getAppById(id));
          if (current && matchesFailedAppRevision(draft, current)) {
            outcome = { kind: 'persisted-failed', configuration: current };
          }
        },
      ));
  return outcome;
}

/**
 * Toggle app enablement status.
 * @param row - Target app row.
 */
async function toggleStatus(row: AppGridRow) {
  const status =
    row.status === CommonStatus.ENABLED
      ? CommonStatus.DISABLED
      : CommonStatus.ENABLED;
  await handleRequest(
    () => changeAppStatus(row.id, status, row.desired_revision),
    async () => {
      message.success($t('common.action.changeStatusSuccess'));
      await gridApi.query();
    },
  );
}

/**
 * Delete app after confirmation.
 * @param row - Target app row.
 */
function handleDelete(row: AppGridRow) {
  confirm({
    content: $t('common.action.deleteConfirm', {
      entityType: $t(`entity.${EntityType.APP.toLowerCase()}`),
      name: row.name,
    }),
    icon: 'warning',
    title: $t('common.tips'),
  })
    .then(async () => {
      await handleRequest(
        () => deleteApp(row.id, row.desired_revision),
        async () => {
          message.success(
            $t('common.action.deleteSuccessWithName', { name: row.name }),
          );
          await gridApi.query();
        },
      );
    })
    .catch(() => {});
}

onMounted(() => {
  void loadPluginOptions();
});
</script>

<template>
  <Page auto-content-height>
    <Grid>
      <template #status="{ row }">
        <Switch
          :checked="row.status === CommonStatus.ENABLED"
          @update:checked="toggleStatus(row)"
        />
      </template>
      <template #configurationState="{ row }">
        <Tooltip
          :title="
            row.activation_error ||
            $t('page.northward.app.configuration.revision', {
              desired: row.desired_revision,
              applied: row.applied_revision ?? '—',
            })
          "
        >
          <Tag
            :color="
              row.configuration_state === 'active'
                ? 'green'
                : row.configuration_state === 'failed'
                  ? 'red'
                  : 'orange'
            "
          >
            {{
              $t(`page.northward.app.configuration.${row.configuration_state}`)
            }}
          </Tag>
        </Tooltip>
      </template>
      <template #toolbar-actions>
        <Button class="mr-2" type="primary" @click="handleCreate">
          <span>{{
            `${$t('common.createWithName', {
              name: $t('page.northward.app.title'),
            })}`
          }}</span>
        </Button>
      </template>
    </Grid>
    <FormDrawer :submit="handleFormSubmit" />
    <SubModal @submitted="handleSubscriptionSubmit" />
    <AppLogLevelModalRef />
    <CertificateModal />
  </Page>
</template>
