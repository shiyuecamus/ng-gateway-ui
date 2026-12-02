<script setup lang="ts">
import type { ControlHistoryRecord } from '#/api/generated/control-history-page-view';

import { $t } from '@vben/locales';

import { Tag } from 'ant-design-vue';

defineProps<{ state: ControlHistoryRecord['state'] }>();

// Service acceptance and operator resolution do not prove physical execution.
const colors: Record<ControlHistoryRecord['state'], string> = {
  awaitingTermination: 'processing',
  cancelled: 'default',
  dispatching: 'processing',
  expired: 'default',
  failedBeforeDispatch: 'error',
  indeterminate: 'warning',
  partialProtocolCompleted: 'warning',
  partialServiceAccepted: 'warning',
  protocolRejected: 'error',
  protocolSucceeded: 'success',
  registered: 'blue',
  releasePending: 'processing',
  releasePendingLate: 'warning',
  resolvedByOperator: 'purple',
  selected: 'cyan',
  serviceAccepted: 'warning',
};
</script>

<template>
  <Tag :color="colors[state]">{{ $t(`page.control.states.${state}`) }}</Tag>
</template>
