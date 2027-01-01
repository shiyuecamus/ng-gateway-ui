<script lang="ts" setup>
import type { VbenFormProps } from '@vben/common-ui';
import type { IdType } from '@vben/types';

import type { ChannelGridRow } from './modules/schemas/table-columns';
import type { ChangeRequest } from './modules/widgets/edits';

import type { OnActionClickParams, VxeGridProps } from '#/adapter/vxe-table';

import { provide, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Page, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { useRequestHandler } from '@vben/hooks';
import { $t, i18n } from '@vben/locales';
import { CommonStatus } from '@vben/types';

import { useIntervalFn } from '@vueuse/core';
import { Button, message, Popconfirm, Switch } from 'ant-design-vue';

import { gridPageTotal } from '#/adapter/page-total';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  activateChannel,
  fetchChannelPage,
  reviewChangeChannelStatus,
  reviewDeleteChannel,
} from '#/api/core/channel';

import { tr } from '../commissioning/workspace';
import { useChannelSearchFormSchema } from './modules/schemas/search-form';
import { useChannelColumns } from './modules/schemas/table-columns';
import OpcuaClientCertificateModal from './modules/widgets/certificate.vue';
import ConfigViewer from './modules/widgets/config-viewer.vue';
import EditReview from './modules/widgets/edit-review.vue';
import { edits, readHead } from './modules/widgets/edits';
import ChannelForm from './modules/widgets/form.vue';
import LogLevelModal from './modules/widgets/log-level-modal.vue';
import MmsTlsModal from './modules/widgets/mms-tls.vue';
import SubDeviceModal from './modules/widgets/sub-device-manager.vue';

const { handleRequest } = useRequestHandler();
const router = useRouter();
const reviewDialog = ref<InstanceType<typeof EditReview>>();
async function stage(change: ChangeRequest) {
  if (!reviewDialog.value) throw new Error(tr('noEditOwner'));
  return reviewDialog.value.open(change);
}
provide(edits, stage);
const pendingConfigurations = ref(false);
const activating = ref(new Set<IdType>());
let refreshingConfigurations = false;

const formOptions: VbenFormProps = {
  // 默认展开
  collapsed: true,
  schema: useChannelSearchFormSchema(),
  // 控制表单是否显示折叠按钮
  showCollapseButton: true,
  // 按下回车时是否提交表单
  submitOnEnter: false,
};

const gridOptions: VxeGridProps<ChannelGridRow> = {
  checkboxConfig: {
    highlight: true,
  },
  columns: useChannelColumns(onActionClick),
  exportConfig: {},
  height: 'auto', // 如果设置为 auto，则必须确保存在父节点且不允许存在相邻元素，否则会出现高度闪动问题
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
        const sortOrder = sort.order;
        const result = await fetchChannelPage({
          page: String(page.currentPage),
          page_size: String(page.pageSize),
          sort_by: sort.field || undefined,
          sort_order:
            sortOrder === 'asc' || sortOrder === 'desc' ? sortOrder : undefined,
          name: formValues.name,
          status: formValues.status,
        });
        pendingConfigurations.value = result.records.some((channel) =>
          ['activating', 'confirming', 'pending'].includes(
            channel.configuration?.state ?? '',
          ),
        );
        return { ...result, total: gridPageTotal(result.total) };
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

type ChannelGridApi = {
  query: () => Promise<unknown>;
  setState: (state: {
    formOptions: Pick<VbenFormProps, 'schema'>;
    gridOptions: Pick<VxeGridProps<ChannelGridRow>, 'columns'>;
  }) => void;
};

// Note: vxe-table's `DeepPartial<...>` generics can cause TS(2589) (excessively deep instantiation).
// Keep safety via the explicitly-typed `gridOptions` above, and avoid forcing TS to fully expand
// vxe-table's complex conditional types at this call boundary.
const [Grid, gridApi] = (
  useVbenVxeGrid as unknown as (options: any) => readonly [any, ChannelGridApi]
)({
  formOptions,
  gridOptions,
});

watch(i18n.global.locale, () => {
  gridApi.setState({
    formOptions: { schema: useChannelSearchFormSchema() },
    gridOptions: { columns: useChannelColumns(onActionClick) },
  });
});

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: ChannelForm,
});

const [ConfigViewerModal, configViewerModalApi] = useVbenModal({
  connectedComponent: ConfigViewer,
});

const [SubDeviceModalRef, deviceModalApi] = useVbenModal({
  connectedComponent: SubDeviceModal,
});

const [ChannelLogLevelModalRef, channelLogLevelModalApi] = useVbenModal({
  connectedComponent: LogLevelModal,
});

const [CertificateModal, certificateModalApi] = useVbenModal({
  connectedComponent: OpcuaClientCertificateModal,
});

const [MmsTlsModalRef, mmsTlsModalApi] = useVbenModal({
  connectedComponent: MmsTlsModal,
});
useIntervalFn(async () => {
  if (!pendingConfigurations.value || refreshingConfigurations) return;
  refreshingConfigurations = true;
  try {
    await gridApi.query();
  } finally {
    refreshingConfigurations = false;
  }
}, 2000);

async function handleActivate(row: ChannelGridRow) {
  const configuration = row.configuration;
  if (!row.can_activate || !configuration || activating.value.has(row.id))
    return;
  activating.value.add(row.id);
  try {
    const result = await handleRequest(() =>
      activateChannel(
        row.id,
        configuration.desired_revision,
        configuration.state === 'blocked' ? 'confirm' : 'reconnect',
      ),
    );
    if (result?.state === 'failed' || result?.state === 'blocked') {
      message.warning(
        result.lastError ?? $t('page.southward.channel.activation.failed'),
      );
    } else if (result) {
      message.success($t(`page.southward.channel.activation.${result.state}`));
    }
    await gridApi.query();
  } finally {
    activating.value.delete(row.id);
  }
}

function onActionClick({ code, row }: OnActionClickParams<ChannelGridRow>) {
  switch (code) {
    case 'certificate': {
      certificateModalApi
        .setData({
          channelId: row.id,
          channelName: row.name,
        })
        .setState({
          title: $t('page.southward.channel.certificate.titleWithName', {
            name: row.name,
          }),
        })
        .open();
      break;
    }
    case 'commission': {
      void router.push({
        path: '/southward/commissioning',
        query: { channel_id: String(row.id) },
      });
      break;
    }
    case 'configView': {
      handleConfigView(row);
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
    case 'logLevel': {
      channelLogLevelModalApi
        .setData({ channelId: row.id, channelName: row.name })
        .setState({
          title: $t('page.southward.channel.logLevelModal.titleWithName', {
            name: row.name,
          }),
        })
        .open();
      break;
    }
    case 'mmsTls': {
      mmsTlsModalApi.setData({ channelId: row.id }).open();
      break;
    }
    case 'observability': {
      router.push(`/southward/channel/${row.id}/observability`);
      break;
    }
    case 'subDevice': {
      handleSubDevice(row);
      break;
    }
    default: {
      break;
    }
  }
}

const handleCreate = () => {
  formDrawerApi
    .setData({
      type: FormOpenType.CREATE,
    })
    .setState({
      title: $t('common.createWithName', {
        name: $t('page.southward.title'),
      }),
    })
    .open();
};

const handleConfigView = (row: ChannelGridRow) => {
  configViewerModalApi.setData(row.driver_config).open();
};

const handleEdit = (row: ChannelGridRow) => {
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
};

const handleDelete = async (row: ChannelGridRow) => {
  await stage({
    original: [readHead(row)],
    title: tr('editRemove', { name: row.name }),
    prepare: (query) => reviewDeleteChannel(query, row.id),
  });
};

const toggleStatus = async (row: ChannelGridRow) => {
  const status =
    row.status === CommonStatus.ENABLED
      ? CommonStatus.DISABLED
      : CommonStatus.ENABLED;
  await stage({
    original: [readHead(row)],
    title: tr('editToggle', { name: row.name }),
    prepare: (query) => reviewChangeChannelStatus(query, row.id, status),
  });
};

const handleSubDevice = async (row: ChannelGridRow) => {
  deviceModalApi
    .setData({
      channelId: row.id,
      driverId: row.driver_id,
      driverType: row.driver_type,
      channelName: row.name,
    })
    .setState({
      title: `${row.name} - ${$t('page.southward.channel.subDevice')}`,
    })
    .open();
};

const handleFormSubmit = async (change: ChangeRequest) => {
  if (await stage(change)) formDrawerApi.close();
};
</script>

<template>
  <Page auto-content-height>
    <EditReview ref="reviewDialog" @applied="gridApi.query()" />
    <Grid>
      <template #configuration="{ row }">
        <div v-if="row.configuration" class="flex flex-col gap-1 py-1">
          <Tag
            :color="
              row.configuration.state === 'active'
                ? 'green'
                : ['failed', 'blocked'].includes(row.configuration.state)
                  ? 'red'
                  : 'orange'
            "
            class="w-fit"
          >
            {{
              $t(`page.southward.channel.activation.${row.configuration.state}`)
            }}
          </Tag>
          <span class="text-xs text-muted-foreground">
            {{
              $t('page.southward.channel.activation.revisions', {
                desired: row.configuration.desired_revision,
                applied: row.configuration.applied_revision ?? '—',
              })
            }}
          </span>
          <span
            v-if="row.configuration.last_error"
            class="text-xs text-destructive"
          >
            {{ row.configuration.last_error }}
          </span>
          <code
            v-if="row.engineering_publication"
            class="block max-w-full truncate text-xs"
            :title="row.engineering_publication.source_digest"
            >SHA-256: {{ row.engineering_publication.source_digest }}
          </code>
          <Popconfirm
            v-if="
              row.can_activate &&
              ['blocked', 'failed', 'pending'].includes(row.configuration.state)
            "
            :title="
              tr(
                row.configuration.state === 'blocked'
                  ? 'retryConfirmation'
                  : 'activationConfirm',
                {
                  id: row.id,
                  revision: row.configuration.desired_revision,
                },
              )
            "
            @confirm="handleActivate(row)"
          >
            <Button size="small" :loading="activating.has(row.id)">
              {{
                row.configuration.state === 'blocked'
                  ? tr('confirmOnly')
                  : $t('page.southward.channel.activation.retry')
              }}
            </Button>
          </Popconfirm>
        </div>
        <span v-else>—</span>
      </template>
      <template #status="{ row }">
        <Switch
          :checked="row.status === CommonStatus.ENABLED"
          @update:checked="toggleStatus(row)"
        />
      </template>
      <template #toolbar-actions>
        <Button class="mr-2" @click="router.push('/southward/commissioning')">
          {{ $t('page.commissioning.title') }}
        </Button>
        <Button class="mr-2" type="primary" @click="handleCreate">
          <span>{{
            `${$t('common.createWithName', { name: $t('page.southward.title') })}`
          }}</span>
        </Button>
      </template>
    </Grid>
    <FormDrawer @submit="handleFormSubmit" />
    <ConfigViewerModal />
    <SubDeviceModalRef />
    <ChannelLogLevelModalRef />
    <CertificateModal />
    <MmsTlsModalRef />
  </Page>
</template>
