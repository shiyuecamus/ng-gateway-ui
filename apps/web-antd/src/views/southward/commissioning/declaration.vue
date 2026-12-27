<script setup lang="ts">
import type {
  CommissioningSourceRequest,
  JsonValue,
  ManualPoint,
} from '#/api/generated/commissioning-source-request';

import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue';

import { IconifyIcon } from '@vben/icons';
import { DataType } from '@vben/types';
import { downloadFileFromBlob } from '@vben/utils';

import {
  Alert,
  Button,
  Card,
  Form,
  FormItem,
  Input,
  InputNumber,
  Select,
  TabPane,
  Tabs,
  Textarea,
} from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';

import { object, summary, tr, useSession } from './workspace';

const { draft, deviceRef, options, run, locked, go, refresh, inspect } =
  useSession();
const protocol = draft.value.protocol;
const current = object(
  draft.value.devices.find((row) => row.local_ref === deviceRef.value)
    ?.driver_config,
);
const record = reactive({
  name: '',
  key: '',
  unit: '',
  ioa: undefined as number | undefined,
  typeId: undefined as number | undefined,
  ca: typeof current.ca === 'number' ? current.ca : undefined,
  nodeId: '',
  reference: '',
  constraint: 'ST',
  access: 0,
});
const dataType = shallowRef<ManualPoint['data_type']>();
const custom = ref('');
const tab = ref('project');
const drag = ref(false);
const pending = shallowRef<File[]>([]);
const completed = ref(0);
const processing = ref(false);
const problem = ref('');
const label = ref('');
const file = computed(() => pending.value[0]);
const excel = (original: File) => /\.xlsx$/iu.test(original.name);
const mb = (n: number | string) => (Number(n) / 1024 / 1024).toFixed(1);
const workbook = options.workbook;
const invalidFile = computed(() =>
  pending.value.find(
    (row) =>
      row.size === 0 ||
      row.size > (excel(row) ? Number(workbook.file_bytes) : available),
  ),
);
const detail = computed(() =>
  tr('workbookLimit', {
    file: mb(workbook.file_bytes),
    entry: mb(workbook.entry_bytes),
    total: mb(workbook.expanded_bytes),
    cells: Number(workbook.cells).toLocaleString(),
    mapped: mb(workbook.row_bytes),
    rows: workbook.rows.toLocaleString(),
  }),
);
const names = computed(() =>
  pending.value.length > 1
    ? tr('batch', { count: pending.value.length })
    : file.value?.name || tr('chooseFile'),
);
const example = {
  iec104: ['point', '4660', 'Battery', 'battery', '0', '', '0', '101', '1'],
  opcua: [
    'point',
    '',
    'Level',
    'level',
    '9',
    'm',
    '0',
    'nsu=urn:example:plant;s=Level',
    '',
  ],
  iec61850: [
    'point',
    'Plant',
    'Position',
    'position',
    '5',
    '',
    '0',
    'Plant/XCBR1.Pos.stVal',
    'ST',
  ],
}[protocol];
async function download() {
  await run(async () => {
    const blob = await commissioning.template(
      draft.value.draft_id,
      disposed.signal,
    );
    if (!disposed.signal.aborted)
      downloadFileFromBlob({
        source: blob,
        fileName: `${protocol}-commissioning.xlsx`,
      });
  });
}
const available = Number(options.max_input_bytes);
const disposed = new AbortController();
const shape = computed(() => {
  const basis = {
    iec104: { device: '1', driver_config: { ioa: 101, typeId: 1 } },
    opcua: { driver_config: { nodeId: 'nsu=urn:example:plant;s=SwitchA' } },
    iec61850: {
      device: 'Plant',
      driver_config: {
        kind: 'read',
        configuration: {
          objectReference: 'Plant/XCBR1.Pos.stVal',
          functionalConstraint: 'ST',
          valuePath: [],
        },
      },
    },
  }[protocol];
  return JSON.stringify(
    {
      protocol,
      points: [
        {
          name: 'Switch A',
          key: 'switch_a',
          data_type: protocol === 'iec61850' ? 5 : 0,
          ...basis,
        },
      ],
    },
    null,
    2,
  );
});
const typeOptions = Object.entries(DataType).map(([label, value]) => ({
  label,
  value,
}));
const modes = [0, 1, 2].map((value) => ({
  value,
  label: tr(`access.${value}`),
}));
const bytes = computed(() =>
  tr('inputLimit', {
    mb: (available / 1024 / 1024).toFixed(1),
    rows: options.max_candidates.toLocaleString(),
  }),
);

onBeforeUnmount(() => disposed.abort());

function exact(): JsonValue {
  if (custom.value.trim()) {
    const config: unknown = JSON.parse(custom.value);
    if (!config || typeof config !== 'object' || Array.isArray(config))
      throw new Error(tr('objectExpected'));
    return config as JsonValue;
  }
  if (
    protocol === 'iec104' &&
    record.ioa !== undefined &&
    record.typeId &&
    record.access !== 1
  ) {
    return { ioa: record.ioa, typeId: record.typeId };
  }
  if (protocol === 'opcua' && record.nodeId.trim())
    return { nodeId: record.nodeId.trim() };
  if (
    protocol === 'iec61850' &&
    record.reference.trim() &&
    record.constraint.trim() &&
    record.access === 0
  ) {
    return {
      kind: 'read',
      configuration: {
        objectReference: record.reference.trim(),
        functionalConstraint: record.constraint.trim(),
        valuePath: [],
      },
    };
  }
  throw new Error(tr('provideExact'));
}

async function submit() {
  if (locked.value || processing.value) return;
  const project = tab.value === 'project';
  if (project && (pending.value.length === 0 || invalidFile.value)) return;
  await run(async () => {
    processing.value = true;
    problem.value = '';
    let current = draft.value;
    let destination = '';
    try {
      do {
        const original = pending.value[0];
        const previous = current;
        const version = previous.draft_rev;
        let source: CommissioningSourceRequest;
        if (project) {
          if (!original) break;
          const description = label.value.trim() || original.name;
          const text = excel(original)
            ? undefined
            : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
                await original.arrayBuffer(),
              );
          source = {
            label: description,
            expected_draft_rev: version,
            project: text,
          };
        } else {
          if (
            !record.name.trim() ||
            !record.key.trim() ||
            dataType.value === undefined
          )
            throw new Error(tr('manualRequired'));
          const manual: ManualPoint = {
            name: record.name.trim(),
            key: record.key.trim(),
            data_type: dataType.value,
            unit: record.unit.trim() || undefined,
            access_mode: record.access,
            driver_config: exact(),
            device: protocol === 'iec104' ? record.ca?.toString() : undefined,
          };
          source = {
            label: manual.name,
            expected_draft_rev: version,
            manual: [manual],
          };
        }
        if (disposed.signal.aborted) return;
        const next =
          project && original && excel(original)
            ? await commissioning.workbook(
                previous.draft_id,
                { label: source.label, expected_draft_rev: version },
                original,
                disposed.signal,
              )
            : await commissioning.source(
                previous.draft_id,
                source,
                disposed.signal,
              );
        if (disposed.signal.aborted) return;
        current = await refresh();
        if (disposed.signal.aborted) return;
        const added = current.sources.filter(
          (row) =>
            !previous.sources.some((old) => old.source_id === row.source_id),
        );
        if (
          current.draft_rev !== next.draft_rev ||
          added.length !== 1 ||
          !added[0]
        )
          throw new Error(tr('stale'));
        destination = added[0].source_id;
        if (!project) break;
        completed.value++;
        pending.value = pending.value.slice(1);
      } while (pending.value.length > 0);
      if (destination) inspect(destination);
    } catch (error) {
      if (!project) throw error;
      if (!disposed.signal.aborted)
        problem.value = tr('batchFailed', {
          name: pending.value[0]?.name ?? '—',
          count: completed.value,
          reason: summary(error),
        });
    } finally {
      processing.value = false;
    }
  });
}

function chooseFiles(files?: FileList | null) {
  if (locked.value || !files?.length) return;
  pending.value = [...files];
  label.value = '';
  completed.value = 0;
  problem.value = '';
}
function choose(event: Event) {
  const input = event.target as HTMLInputElement;
  chooseFiles(input.files);
  input.value = '';
}
function drop(event: DragEvent) {
  drag.value = false;
  chooseFiles(event.dataTransfer?.files);
}
</script>

<template>
  <Card :title="tr('offlineSource')">
    <Alert
      v-if="protocol === 'iec61850'"
      class="mb-3"
      show-icon
      :message="tr('sclHint')"
    >
      <template #action>
        <Button @click="go('engineering')">
          {{ tr('openModel') }}
        </Button>
      </template>
    </Alert>
    <Tabs v-model:active-key="tab" size="small">
      <TabPane key="project" :tab="tr('import')">
        <label
          class="drop-zone"
          :class="{ hover: drag }"
          @dragover.prevent="drag = true"
          @dragleave="drag = false"
          @drop.prevent="drop"
        >
          <IconifyIcon icon="lucide:file-up" class="size-7 text-primary" />
          <span class="break-all font-medium">{{ names }}</span>
          <span class="text-xs text-muted-foreground">{{ bytes }}</span>
          <input
            type="file"
            multiple
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.json,application/json"
            data-testid="point-table"
            :disabled="locked"
            class="sr-only"
            @change="choose"
          />
        </label>
        <p class="mt-3 text-xs text-muted-foreground">{{ detail }}</p>
        <Alert
          v-if="invalidFile"
          type="error"
          class="my-3"
          :message="tr('fileTooLarge', { name: invalidFile.name })"
        />
        <Alert
          v-if="problem"
          type="error"
          class="my-3"
          :message="problem"
          data-testid="workbook-problem"
        />
        <div
          v-if="pending.length > 1 || completed"
          class="my-3 space-y-2 text-sm"
        >
          <p>
            {{
              tr('independent', {
                count: completed,
                total: completed + pending.length,
              })
            }}
          </p>
          <div class="max-h-40 overflow-auto">
            <div
              v-for="(row, i) in pending"
              :key="i"
              class="flex justify-between gap-2"
            >
              <span class="truncate">
                {{ row.name }} · {{ mb(row.size) }} MiB
              </span>
              <Button
                v-if="!locked"
                type="link"
                size="small"
                @click="pending = pending.filter((_, index) => index !== i)"
              >
                {{ tr('unselect') }}
              </Button>
            </div>
          </div>
        </div>
        <Input
          v-if="pending.length === 1 && !completed"
          v-model:value="label"
          :aria-label="tr('referenceLabel')"
          class="mt-3"
          :disabled="locked"
          :placeholder="tr('referenceLabel')"
          :maxlength="256"
        />
        <Button
          class="mt-3"
          size="small"
          :disabled="locked"
          data-testid="template"
          @click="download"
        >
          {{ tr('template') }}
        </Button>
        <details class="my-4">
          <summary class="cursor-pointer text-muted-foreground">
            {{ tr('format') }}
          </summary>
          <p class="my-2">{{ tr('formatHelp') }}</p>
          <h4 class="my-2 font-medium">{{ tr('excel') }}</h4>
          <p class="text-sm">{{ tr('literalOnly') }}</p>
          <dl
            class="my-2 grid grid-cols-[minmax(8rem,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded bg-muted p-3 text-xs"
          >
            <template
              v-for="(column, i) in [
                'kind',
                'device',
                'name',
                'key',
                'data_type',
                'unit',
                'access_mode',
                'address',
                'configuration',
              ]"
              :key="column"
            >
              <dt>
                <code>{{ column }}</code>
              </dt>
              <dd class="break-all">{{ example[i] || '—' }}</dd>
            </template>
          </dl>
          <p v-if="protocol === 'opcua'" class="text-xs text-muted-foreground">
            {{ tr('methodTable') }}
          </p>
          <h4 class="my-2 font-medium">JSON</h4>
          <pre class="overflow-auto rounded bg-muted p-3 text-xs">{{
            shape
          }}</pre>
          <div class="mt-3 flex flex-wrap gap-1 text-xs">
            <code
              v-for="kind in typeOptions"
              :key="kind.value"
              class="rounded border px-2 py-1"
            >
              {{ kind.value }} · {{ kind.label }}
            </code>
          </div>
        </details>
        <Button
          :disabled="locked || !file || !!invalidFile"
          :loading="processing"
          data-testid="parse"
          type="primary"
          @click="submit"
        >
          {{ tr('parse') }}
        </Button>
      </TabPane>
      <TabPane key="manual" :tab="tr('manual')">
        <Form layout="vertical" :disabled="locked">
          <div class="grid gap-x-3 sm:grid-cols-2">
            <FormItem :label="tr('pointName')">
              <Input
                v-model:value="record.name"
                :aria-label="tr('pointName')"
                :maxlength="256"
              />
            </FormItem>
            <FormItem :label="tr('pointKey')">
              <Input
                v-model:value="record.key"
                :aria-label="tr('pointKey')"
                :maxlength="256"
              />
            </FormItem>
            <FormItem :label="tr('dataType')">
              <Select
                v-model:value="dataType"
                :aria-label="tr('dataType')"
                :options="typeOptions"
              />
            </FormItem>
            <FormItem :label="tr('unit')">
              <Input v-model:value="record.unit" :aria-label="tr('unit')" />
            </FormItem>
          </div>
          <FormItem v-if="options.controls" :label="tr('declared')">
            <Select
              v-model:value="record.access"
              :options="modes"
              :aria-label="tr('declared')"
            />
          </FormItem>
          <template v-if="protocol === 'iec104'">
            <FormItem :label="tr('ca')">
              <InputNumber
                v-model:value="record.ca"
                :min="1"
                :max="65534"
                class="w-full"
                :precision="0"
                :aria-label="tr('ca')"
              />
            </FormItem>
            <div class="grid grid-cols-2 gap-x-3">
              <FormItem :label="tr('ioa')">
                <InputNumber
                  v-model:value="record.ioa"
                  :disabled="!!custom.trim() || record.access === 1 || locked"
                  :min="0"
                  :max="16777215"
                  :precision="0"
                  class="w-full"
                  :aria-label="tr('ioa')"
                />
              </FormItem>
              <FormItem label="TypeID">
                <InputNumber
                  v-model:value="record.typeId"
                  :disabled="!!custom.trim() || record.access === 1 || locked"
                  :min="1"
                  :max="255"
                  class="w-full"
                  :precision="0"
                  aria-label="TypeID"
                />
              </FormItem>
            </div>
          </template>
          <FormItem v-else-if="protocol === 'opcua'" :label="tr('nodeId')">
            <Input
              v-model:value="record.nodeId"
              :disabled="locked || !!custom.trim()"
              :aria-label="tr('nodeId')"
            />
          </FormItem>
          <div v-else class="grid gap-x-3 sm:grid-cols-[minmax(0,1fr)_6rem]">
            <FormItem :label="tr('reference')">
              <Input
                v-model:value="record.reference"
                :disabled="locked || !!custom.trim()"
                :aria-label="tr('reference')"
              />
            </FormItem>
            <FormItem label="FC">
              <Input
                v-model:value="record.constraint"
                :disabled="locked || !!custom.trim()"
                aria-label="FC"
              />
            </FormItem>
          </div>
          <Alert
            v-if="record.access !== 0"
            type="warning"
            show-icon
            :message="tr('declareHelp')"
            class="mb-3"
          />
          <details
            :open="record.access !== 0 && protocol !== 'opcua'"
            class="mb-4"
          >
            <summary class="cursor-pointer text-muted-foreground">
              {{ tr('fullConfig') }}
            </summary>
            <Textarea
              v-model:value="custom"
              :aria-label="tr('fullConfig')"
              :rows="4"
              class="mt-3"
            />
          </details>
          <Button
            data-testid="save-manual"
            type="primary"
            :disabled="locked"
            @click="submit"
          >
            {{ tr('stagePoint') }}
          </Button>
        </Form>
      </TabPane>
    </Tabs>
  </Card>
</template>

<style scoped>
.drop-zone {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  justify-content: center;
  padding: 32px 16px;
  text-align: center;
  cursor: pointer;
  background: hsl(var(--muted) / 40%);
  border: 1px dashed hsl(var(--border));
  border-radius: 10px;
}

.drop-zone:focus-within,
.drop-zone.hover,
.drop-zone:hover {
  background: hsl(var(--primary) / 5%);
  border-color: hsl(var(--primary));
}
</style>
