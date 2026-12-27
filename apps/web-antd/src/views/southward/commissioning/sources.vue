<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';

import { useNow } from '@vueuse/core';
import {
  Alert,
  Button,
  Card,
  Form,
  FormItem,
  Input,
  InputNumber,
  Select,
  Tag,
  Textarea,
} from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';

import Declaration from './declaration.vue';
import { object, timestamp, tr, useSession } from './workspace';

const {
  draft,
  deviceRef,
  locked,
  busy,
  options,
  task,
  active,
  go,
  run,
  inspect,
  command,
  progress,
  openAsset,
} = useSession();
const route = draft.value;
const choice = object(
  route.devices.find((item) => item.local_ref === deviceRef.value)
    ?.driver_config,
);
const duration = ref(
  Math.min(route.observable ? 60 : 300, options.task_seconds),
);
const nativeDevice = ref('');
const ca = shallowRef(typeof choice.ca === 'number' ? choice.ca : undefined);
const domains = ref(
  typeof choice.logicalDevice === 'string' ? choice.logicalDevice : '',
);
const group = ref(20);
const counterGroup = ref(5);
const parent = ref('i=85');
const now = useNow({ interval: 1000 });
const remaining = computed(() =>
  Math.max(
    0,
    Math.ceil(
      (Number(task.value?.expires_ms ?? 0) - now.value.getTime()) / 1000,
    ),
  ),
);
const connected = computed(
  () =>
    task.value?.phase === 'connected' &&
    task.value.draft_rev === draft.value.draft_rev,
);
const passive = computed(() => draft.value.observable && options.observe);
const isolated = computed(
  () => !passive.value && draft.value.isolated_endpoint && options.isolated,
);
const launching = computed(() => !task.value && !!draft.value.task_id);
const domainList = computed(() =>
  domains.value
    .split(/[\n,]/u)
    .map((v) => v.trim())
    .filter(Boolean),
);
const canInterrogate = computed(
  () =>
    ca.value !== undefined &&
    Number.isInteger(ca.value) &&
    ca.value > 0 &&
    ca.value < 65_535,
);
const scope = computed(() => tr(`observationScope.${draft.value.protocol}`));
const kinds = computed(() => draft.value.sources.toReversed());
const key = computed(
  () =>
    ({ iec104: 'station', iec61850: 'association', opcua: 'session' })[
      route.protocol
    ],
);
async function start() {
  if (locked.value || (!passive.value && !isolated.value)) return;
  const current = draft.value;
  const device = current.device_id
    ? undefined
    : nativeDevice.value.trim() || undefined;
  await run(async () => {
    const target = passive.value
      ? { mode: 'observe' as const, device }
      : { mode: 'connect' as const, endpoint: current.isolated_endpoint };
    const next = await commissioning.start(current.draft_id, {
      ...target,
      duration_secs: duration.value,
      expected_draft_rev: current.draft_rev,
    });
    progress(next);
  });
}

function collect() {
  const [first, ...rest] = domainList.value;
  if (first && rest.length < 256)
    void command({ operation: 'mms', domains: [first, ...rest] });
}
</script>

<template>
  <div class="grid items-start gap-4 xl:grid-cols-2">
    <div class="grid min-w-0 gap-4">
      <Card :title="tr('liveSource')">
        <template #extra>
          <Tag v-if="passive" color="green">{{ tr('production') }}</Tag>
          <Tag v-else-if="isolated" color="gold">{{ tr('lab') }}</Tag>
          <Tag v-else>{{ tr('offline') }}</Tag>
        </template>
        <Alert
          v-if="passive"
          :message="tr('observeOnly')"
          :description="tr('passiveHelp')"
          type="success"
          show-icon
        />
        <Alert
          v-else-if="isolated"
          type="warning"
          :message="
            tr('allowTarget', { address: draft.isolated_endpoint ?? '—' })
          "
          :description="tr(`isolation.${draft.protocol}`)"
          show-icon
        />
        <Alert
          v-else-if="!active"
          show-icon
          :message="tr('noTask')"
          :description="tr('noTaskHelp')"
        >
          <template #action>
            <Button @click="go('connection')">
              {{ tr('connectionSettings') }}
            </Button>
          </template>
        </Alert>
        <Form
          v-if="!active && (passive || isolated)"
          class="mt-4"
          layout="vertical"
          :disabled="locked"
        >
          <FormItem v-if="passive && !draft.device_id" :label="scope">
            <Input
              v-model:value="nativeDevice"
              :aria-label="scope"
              :placeholder="tr('wholeChannel')"
              :maxlength="256"
            />
          </FormItem>
          <p v-if="passive && draft.device_id" class="mb-2">
            {{ tr('oneDevice', { id: draft.device_id }) }}
          </p>
          <div class="flex flex-wrap items-end gap-3">
            <FormItem class="!mb-0" :label="tr('seconds')">
              <InputNumber
                v-model:value="duration"
                :aria-label="tr('seconds')"
                :precision="0"
                :min="1"
                :max="options.task_seconds"
              />
            </FormItem>
            <Button
              type="primary"
              :data-testid="passive ? 'observe' : 'connect'"
              :disabled="locked || !duration"
              @click="start"
            >
              {{ tr(passive ? 'observe' : 'testConnection') }}
            </Button>
            <span v-if="!task && passive" class="pb-1 text-muted-foreground">{{
              tr('notStarted')
            }}</span>
          </div>
        </Form>
        <div
          v-if="task || launching"
          class="mt-4 rounded-lg border p-3"
          data-testid="task-status"
          aria-live="polite"
        >
          <div class="flex flex-wrap items-center gap-2">
            <Tag :color="connected ? 'green' : active ? 'blue' : 'default'">
              {{ tr(`phase.${task?.phase ?? 'preparing'}`) }}
            </Tag>
            <span v-if="active && task">{{
              tr('remaining', { seconds: remaining })
            }}</span>
            <span v-if="task">
              {{ tr('candidates', { count: task.entries }) }} ·
              {{ tr('gaps', { count: task.gaps }) }}
            </span>
          </div>
          <template v-if="task && route.protocol === 'opcua' && task.directory">
            <div class="mt-3 flex flex-wrap gap-2" data-testid="ua-status">
              <Tag color="green">{{ tr('foundEndpoints') }}</Tag>
              <Tag v-if="task.browsed" color="green">
                {{ tr('identityVerified') }}
              </Tag>
              <Tag v-else>{{ tr('sessionNotConfirmed') }}</Tag>
              <Tag v-if="task.browsed" color="green">{{ tr('browsed') }}</Tag>
            </div>
            <p v-if="task.browsed" class="mt-2 text-xs text-muted-foreground">
              {{ tr('directoryLimit') }}
            </p>
            <p v-else-if="connected" class="mt-2 text-sm">
              {{ tr(`connected.${key}`) }}
            </p>
          </template>
          <p v-else-if="connected" class="my-2 text-sm">
            {{ tr(`connected.${key}`) }}
          </p>
          <Alert
            v-if="task?.problem"
            class="mt-2"
            type="error"
            show-icon
            :message="tr(`problem.${task.problem}`)"
            data-testid="protocol-problem"
          />
          <p
            v-else-if="
              task?.detail && (!task.directory || task.phase === 'failed')
            "
            class="mt-2 break-words"
          >
            {{ task.detail }}
          </p>
          <p
            v-if="
              task &&
              !active &&
              !task.entries &&
              !task.problem &&
              task.phase !== 'failed'
            "
            class="mt-2"
          >
            {{ tr('notObserved') }}
          </p>
        </div>
        <Form
          v-if="task && connected && options.isolated"
          class="mt-4"
          layout="vertical"
          :disabled="busy"
        >
          <Button
            v-if="task.services"
            data-testid="find-services"
            @click="command({ operation: 'services' })"
          >
            {{ tr(`listServices.${draft.protocol}`) }}
          </Button>
          <FormItem
            v-if="task.directory"
            class="mt-3"
            :label="tr('browseFrom')"
          >
            <div class="flex gap-2">
              <Input
                v-model:value="parent"
                :aria-label="tr('browseFrom')"
                data-testid="browse-from"
              />
              <Button
                data-testid="browse-directory"
                :disabled="!parent.trim()"
                @click="command({ operation: 'browse', parent: parent.trim() })"
              >
                {{ tr('browse') }}
              </Button>
            </div>
          </FormItem>
          <template v-if="task.mms">
            <FormItem class="mt-3" :label="tr('domainList')">
              <Textarea
                v-model:value="domains"
                :aria-label="tr('domainList')"
                :rows="3"
                data-testid="domains"
              />
            </FormItem>
            <Button
              data-testid="collect-mms"
              :disabled="domainList.length === 0 || domainList.length > 256"
              @click="collect"
            >
              {{ tr('capture') }}
            </Button>
          </template>
          <template v-if="task.interrogation">
            <FormItem :label="tr('ca')">
              <InputNumber
                v-model:value="ca"
                class="w-full"
                :aria-label="tr('ca')"
                :min="1"
                :max="65534"
                :precision="0"
                data-testid="ca"
              />
            </FormItem>
            <p v-if="!canInterrogate" class="mb-3 text-muted-foreground">
              {{ tr('caNeeded') }}
            </p>
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="grid gap-2">
                <Select
                  v-model:value="group"
                  :aria-label="tr('general')"
                  :options="
                    Array.from({ length: 17 }, (_, i) => ({
                      value: i + 20,
                      label: i ? tr('group', { group: i }) : tr('allStations'),
                    }))
                  "
                />
                <Button
                  data-testid="general"
                  :disabled="!canInterrogate"
                  @click="
                    command({ operation: 'general', ca, qualifier: group })
                  "
                >
                  {{ tr('general') }}
                </Button>
              </div>
              <div class="grid gap-2">
                <Select
                  v-model:value="counterGroup"
                  :aria-label="tr('counter')"
                  :options="
                    Array.from({ length: 5 }, (_, i) => ({
                      value: i + 1,
                      label:
                        i === 4
                          ? tr('allCounters')
                          : tr('group', { group: i + 1 }),
                    }))
                  "
                />
                <Button
                  data-testid="counter"
                  :disabled="!canInterrogate"
                  @click="
                    command({
                      operation: 'counter',
                      ca,
                      qualifier: counterGroup,
                    })
                  "
                >
                  {{ tr('counter') }}
                </Button>
              </div>
            </div>
          </template>
        </Form>
      </Card>
      <Card
        v-if="draft.sources.length > 0"
        :title="tr('sourcesCount', { count: draft.sources.length })"
      >
        <div
          v-for="item in kinds"
          :key="item.source_id"
          class="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-none"
        >
          <div class="min-w-0">
            <div class="break-words font-medium">{{ item.label }}</div>
            <div class="mt-1 text-xs text-muted-foreground">
              {{ tr(`source.${item.kind}`) }} ·
              {{ timestamp(item.created_ms) }} ·
              {{ tr('candidates', { count: item.entries })
              }}<span v-if="item.retired">
                · {{ tr('retiredEntries', { count: item.retired }) }}
              </span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <Tag v-if="item.gaps || !item.complete" color="gold">
              {{ tr('partial') }}
            </Tag>
            <Button
              v-if="item.asset_digest && ['scl', 'mms'].includes(item.kind)"
              size="small"
              @click="openAsset(item.asset_digest)"
            >
              {{ tr('step.engineering') }}
            </Button>
            <Button size="small" @click="inspect(item.source_id)">
              {{ tr('view') }}
            </Button>
          </div>
        </div>
      </Card>
    </div>
    <Declaration />
  </div>
</template>
