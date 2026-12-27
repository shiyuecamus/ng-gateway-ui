<script setup lang="ts">
import type { LifecycleView } from '#/api/generated/lifecycle-view';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Descriptions, DescriptionsItem, Spin } from 'ant-design-vue';

import { requestClient } from '#/api/request';

import { quotaText } from './presentation';

const props = defineProps<{ active: boolean }>();
const snapshot = ref<LifecycleView>();
const loading = ref(false);
const failed = ref(false);
let activeRequest: AbortController | undefined;

async function refresh() {
  activeRequest?.abort();
  if (!props.active) return;
  const request = new AbortController();
  activeRequest = request;
  loading.value = true;
  failed.value = false;
  try {
    const value = await requestClient.get<LifecycleView>('/system/lifecycle', {
      signal: request.signal,
    });
    if (!request.signal.aborted) snapshot.value = value;
  } catch {
    if (!request.signal.aborted) {
      failed.value = true;
      snapshot.value = undefined;
    }
  } finally {
    if (activeRequest === request) loading.value = false;
  }
}

function availability(ready: boolean) {
  return quotaText(ready ? 'process.available' : 'process.unavailable');
}

watch(() => props.active, refresh, { immediate: true });
onBeforeUnmount(() => activeRequest?.abort());
defineExpose({ refresh });
</script>

<template>
  <section :aria-label="quotaText('process.title')" class="mb-4">
    <h3 class="mb-2 font-medium">{{ quotaText('process.title') }}</h3>
    <Spin :spinning="loading">
      <Alert
        v-if="failed"
        :message="quotaText('process.loadFailed')"
        type="warning"
      />
      <Descriptions
        v-if="snapshot"
        bordered
        size="small"
        :column="{ xs: 1, sm: 2 }"
      >
        <DescriptionsItem :label="quotaText('process.phase')">
          {{ quotaText(`process.phases.${snapshot.phase}`) }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.channels')">
          {{ snapshot.connected_channels }} / {{ snapshot.channels }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.management')">
          {{ availability(snapshot.management_ready) }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.persistence')">
          {{ availability(snapshot.persistence_ready) }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.control')">
          {{ availability(snapshot.control_ready) }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.configuration')">
          {{ availability(snapshot.configuration_ready) }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.managedMemory')">
          {{ snapshot.managed_bytes_used }} /
          {{ snapshot.managed_bytes_limit }} B
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.runtimeMemory')">
          {{ snapshot.runtime_bytes_used }} /
          {{ snapshot.runtime_bytes_limit }} B
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.driverModel')" :span="2">
          <span data-testid="charged-driver-models">
            {{ snapshot.driver_model_bytes_used }} /
            {{ snapshot.driver_model_bytes_limit }} B
          </span>
          <div class="text-xs text-secondary">
            {{ quotaText('process.driverModelHint') }}
          </div>
        </DescriptionsItem>
        <DescriptionsItem
          v-if="snapshot.previous_run?.deliveries"
          :label="quotaText('process.deliveries')"
          :span="2"
        >
          {{
            quotaText('process.deliveryCounts', {
              ...snapshot.previous_run.deliveries,
            })
          }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.run')" :span="2">
          {{ snapshot.run_id }}
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.previous')" :span="2">
          <template v-if="snapshot.previous_run">
            {{ quotaText(`process.outcomes.${snapshot.previous_run.outcome}`) }}
            · {{ snapshot.previous_run.run_id }}
          </template>
          <template v-else>{{ quotaText('process.first') }}</template>
        </DescriptionsItem>
        <DescriptionsItem
          v-if="snapshot.previous_run"
          :label="quotaText('process.watermark')"
          :span="2"
        >
          <template v-if="snapshot.previous_run.forwarding">
            {{
              quotaText('process.watermarkCounts', {
                wakes: snapshot.previous_run.forwarding.publication_wakes,
                accepted:
                  snapshot.previous_run.forwarding.fully_admitted_dispatches,
                offered: snapshot.previous_run.forwarding.final_dispatches,
              })
            }}
          </template>
          <template v-else>{{ quotaText('process.noWatermark') }}</template>
        </DescriptionsItem>
        <DescriptionsItem :label="quotaText('process.tasks')" :span="2">
          <ul class="m-0 list-none p-0">
            <li
              v-for="task in snapshot.tasks"
              :key="task.role + task.owner.id + task.generation"
            >
              {{ quotaText(`process.roles.${task.role}`) }} ·
              {{ quotaText(`process.states.${task.state}`) }} ({{
                quotaText('process.generation', { value: task.generation })
              }})
            </li>
          </ul>
        </DescriptionsItem>
      </Descriptions>
    </Spin>
  </section>
</template>
