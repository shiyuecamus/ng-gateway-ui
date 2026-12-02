<script lang="ts" setup>
import type { VbenFormProps } from '@vben/common-ui';

import type { UserGridRow } from './modules/schemas/table-columns';

import type { OnActionClickParams, VxeGridProps } from '#/adapter/vxe-table';

import { h } from 'vue';

import {
  confirm,
  Page,
  prompt,
  useAlertContext,
  useVbenDrawer,
  useVbenModal,
} from '@vben/common-ui';
import { FormOpenType } from '@vben/constants';
import { useRequestHandler } from '@vben/hooks';
import { $t } from '@vben/locales';
import { CommonStatus, EntityType } from '@vben/types';

import { Button, Input, message, Switch } from 'ant-design-vue';

import { gridPageTotal } from '#/adapter/page-total';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  changeUserStatus,
  deleteUser,
  fetchUserPage,
  resetUserPassword,
} from '#/api/core/user';

import { searchFormSchema, useColumns } from './modules/schemas';
import UserForm from './modules/widgets/form.vue';
import RoleAssignments from './modules/widgets/roles.vue';

const { handleRequest } = useRequestHandler();

const formOptions: VbenFormProps = {
  // 默认展开
  collapsed: true,
  schema: searchFormSchema,
  // 控制表单是否显示折叠按钮
  showCollapseButton: true,
  // 按下回车时是否提交表单
  submitOnEnter: false,
};

const gridOptions: VxeGridProps<UserGridRow> = {
  checkboxConfig: {
    highlight: true,
    labelField: 'name',
  },
  columns: useColumns(onActionClick),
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
      query: async ({ page }, formValues) => {
        const { total, ...result } = await fetchUserPage({
          page: String(page.currentPage),
          page_size: String(page.pageSize),
          username: formValues?.username,
          status: formValues?.status,
          start_time: formValues?.startTime,
          end_time: formValues?.endTime,
        });
        const records: UserGridRow[] = result.records;
        return { ...result, records, total: gridPageTotal(total) };
      },
    },
  },
  toolbarConfig: {
    custom: true,
    export: true,
    import: true,
    refresh: true,
    zoom: true,
  },
};

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
});

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: UserForm,
});

function onActionClick({ code, row }: OnActionClickParams<UserGridRow>) {
  switch (code) {
    case 'assignRole': {
      handleAssignRole(row);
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
    case 'resetPassword': {
      handleResetPassword(row);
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
        name: $t('page.system.user.title'),
      }),
    })
    .open();
};

const handleEdit = (row: UserGridRow) => {
  formDrawerApi
    .setData({
      type: FormOpenType.EDIT,
      id: row.id,
    })
    .setState({
      title: $t('common.editWithName', {
        name: row.username,
      }),
    })
    .open();
};

const handleResetPassword = (row: UserGridRow) => {
  prompt({
    component: () => {
      // 获取弹窗上下文。注意：只能在setup或者函数式组件中调用
      const { doConfirm } = useAlertContext();
      return h(Input, {
        type: 'password',
        autocomplete: 'new-password',
        onKeydown(e: KeyboardEvent) {
          if (e.key === 'Enter') {
            e.preventDefault();
            // 调用弹窗提供的确认方法
            doConfirm();
          }
        },
        placeholder: $t('ui.placeholder.inputWithName', {
          name: $t('page.system.user.newPassword'),
        }),
      });
    },
    icon: 'question',
    modelPropName: 'value',
    content: '',
    title: $t('page.system.user.resetPassword'),
  }).then(async (val) => {
    if (val) {
      await handleRequest(
        () => resetUserPassword(row.id, val),
        (_) => {
          message.success($t('common.action.resetSuccess'));
        },
      );
    }
  });
};

const [RolesModal, rolesModal] = useVbenModal({
  connectedComponent: RoleAssignments,
});
const handleAssignRole = (row: UserGridRow) =>
  rolesModal.setData({ id: row.id }).open();

const handleDelete = async (row: UserGridRow) => {
  confirm({
    content: $t('common.action.deleteConfirm', {
      entityType: $t(`entity.${EntityType.USER.toLowerCase()}`),
      name: row.username,
    }),
    icon: 'warning',
    title: $t('common.tips'),
  })
    .then(async () => {
      await handleRequest(
        () => deleteUser(row.id),
        (_) => {
          message.success(
            $t('common.action.deleteSuccessWithName', { name: row.username }),
          );
        },
      );
      await gridApi.query();
    })
    .catch(() => {});
};

const toggleStatus = async (row: UserGridRow) => {
  const status =
    row.status === CommonStatus.ENABLED
      ? CommonStatus.DISABLED
      : CommonStatus.ENABLED;
  await handleRequest(
    () => changeUserStatus(row.id, status),
    async (_) => {
      message.success($t('common.action.changeStatusSuccess'));
      await gridApi.query();
    },
  );
};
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
      <template #toolbar-actions>
        <Button class="mr-2" type="primary" @click="handleCreate">
          <span>{{
            `${$t('common.createWithName', { name: $t('page.system.user.title') })}`
          }}</span>
        </Button>
      </template>
    </Grid>
    <FormDrawer @saved="gridApi.query()" />
    <RolesModal @saved="gridApi.query()" />
  </Page>
</template>
