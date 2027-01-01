<script setup lang="ts">
import type {
  AssetInfo,
  AssetPreview,
  ComparisonEvidence,
  ComparisonPage,
  ComparisonReason,
  ComparisonStatus,
  EngineeringStatus,
} from '#/api/core/engineering';

import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  DescriptionsItem,
  Empty,
  Input,
  Select,
  Table,
  Tag,
  Upload,
} from 'ant-design-vue';

import {
  browseEngineering,
  compareEngineering,
  getEngineeringStatus,
  previewEngineeringAsset,
  uploadScl,
} from '#/api/core/engineering';

import {
  describeAccess,
  describeFailure,
  engineeringLabelKey,
  engineeringServiceAlert,
} from './engineering-evidence';

defineOptions({ name: 'Iec61850ComparisonModal' });
type Role = 'declaration' | 'observation';
const roles = ['declaration', 'observation'] as const;
const outcomes: ComparisonStatus[] = [
  'agreement',
  'conflict',
  'declared_only',
  'observed_only',
  'unknown',
];
const key = 'page.southward.channel.engineering.comparison';
const formId = useId();
const status = ref<EngineeringStatus | null>(null);
const serviceAlert = computed(() => engineeringServiceAlert(status.value));
const digests = ref<Record<Role, string>>({ declaration: '', observation: '' });
const previews = ref<Record<Role, AssetPreview | null>>({
  declaration: null,
  observation: null,
});
const servers = ref<Record<Role, number | undefined>>({
  declaration: undefined,
  observation: undefined,
});
const domainChoices = ref<Record<Role, string[]>>({
  declaration: [],
  observation: [],
});
const sourceLoading = ref<Record<Role, boolean>>({
  declaration: false,
  observation: false,
});
const domains = ref<string[]>([]);
const statuses = ref<ComparisonStatus[]>([]);
const result = ref<ComparisonPage | null>(null);
const loading = ref(false);
const error = ref('');
const sourceRequests: Record<Role, AbortController | null> = {
  declaration: null,
  observation: null,
};
const domainRequests: Record<Role, AbortController | null> = {
  declaration: null,
  observation: null,
};
let comparisonRequest: AbortController | null = null;
let statusRequest: AbortController | null = null;
let generation = 0;
let openEpoch = 0;
const pageSize = computed(() => Math.min(status.value?.maxPageNodes ?? 1, 16));
const options = computed(() =>
  [
    ...new Set([
      ...domainChoices.value.declaration,
      ...domainChoices.value.observation,
    ]),
  ].map((value) => ({ label: value, value })),
);
const ready = computed(
  () =>
    roles.every(
      (role) =>
        previews.value[role]?.asset.digest === digests.value[role] &&
        (role === 'declaration'
          ? previews.value[role]?.asset.source.kind === 'scl'
          : ['draft_mms', 'mms'].includes(
              previews.value[role]?.asset.source.kind ?? '',
            )) &&
        servers.value[role] !== undefined &&
        !sourceLoading.value[role],
    ) &&
    domains.value.length > 0 &&
    domains.value.length <= 256 &&
    domains.value.every((name) => /^\w{1,255}$/.test(name)),
);
const rows = computed(
  () =>
    result.value?.findings.map((finding, index) => ({
      ...finding,
      rowKey: result.value!.offset + index,
    })) ?? [],
);
const columns = computed(() => [
  { key: 'location', title: $t(`${key}.location`), width: 220 },
  { key: 'reason', title: $t(`${key}.fact`), width: 150 },
  { key: 'declaration', title: $t(`${key}.declaration`), width: 280 },
  { key: 'observation', title: $t(`${key}.observation`), width: 280 },
  { key: 'status', title: $t(`${key}.outcome`), width: 130 },
]);

function clearComparison() {
  generation += 1;
  comparisonRequest?.abort();
  comparisonRequest = null;
  result.value = null;
  loading.value = false;
  error.value = '';
}
function resetSource(role: Role) {
  sourceRequests[role]?.abort();
  sourceRequests[role] = null;
  domainRequests[role]?.abort();
  domainRequests[role] = null;
  previews.value[role] = null;
  servers.value[role] = undefined;
  domainChoices.value[role] = [];
  sourceLoading.value[role] = false;
  clearComparison();
}
function reset() {
  status.value = null;
  for (const role of roles) resetSource(role);
  digests.value = { declaration: '', observation: '' };
  domains.value = [];
  statuses.value = [];
  statusRequest?.abort();
  statusRequest = null;
}
for (const role of roles) {
  watch(
    () => digests.value[role],
    () => resetSource(role),
    { flush: 'sync' },
  );
  watch(
    () => servers.value[role],
    () => {
      clearComparison();
      void loadDomains(role);
    },
    { flush: 'sync' },
  );
}
watch([domains, statuses], clearComparison, { deep: true, flush: 'sync' });

const [Modal, modalApi] = useVbenModal({
  class: 'w-[1280px] max-w-[96vw]',
  destroyOnClose: true,
  footer: false,
  onCancel() {
    modalApi.close();
  },
  async onOpenChange(open: boolean) {
    const epoch = ++openEpoch;
    reset();
    if (!open) return;
    await nextTick();
    if (epoch !== openEpoch) return;
    const controller = new AbortController();
    statusRequest = controller;
    try {
      const actual = await getEngineeringStatus(controller.signal);
      if (epoch !== openEpoch || controller.signal.aborted) return;
      status.value = actual;
      const selected = modalApi.getData<{ asset: AssetInfo; server: number }>();
      if (!selected || !actual.storeAvailable) return;
      const role =
        selected.asset.source.kind === 'scl' ? 'declaration' : 'observation';
      digests.value[role] = selected.asset.digest;
      await loadSource(
        role,
        Math.floor(selected.server / pageSize.value) * pageSize.value,
        selected.server,
      );
    } catch (error_) {
      if (epoch === openEpoch && !controller.signal.aborted)
        error.value = describeFailure(error_, $t(`${key}.failed`));
    }
  },
});
onBeforeUnmount(() => {
  openEpoch += 1;
  reset();
});
function open(asset: AssetInfo, server: number) {
  modalApi.setData({ asset, server }).open();
}
defineExpose({ open });

async function loadSource(role: Role, offset = 0, preferred?: number) {
  const digest = digests.value[role];
  if (!/^[a-f\d]{64}$/.test(digest)) return;
  sourceRequests[role]?.abort();
  const controller = new AbortController();
  sourceRequests[role] = controller;
  sourceLoading.value[role] = true;
  clearComparison();
  try {
    const preview = await previewEngineeringAsset(
      digest,
      offset,
      pageSize.value,
      controller.signal,
    );
    if (
      sourceRequests[role] !== controller ||
      controller.signal.aborted ||
      digest !== digests.value[role]
    )
      return;
    if (
      role === 'declaration'
        ? preview.asset.source.kind !== 'scl'
        : !['draft_mms', 'mms'].includes(preview.asset.source.kind)
    ) {
      error.value = $t(`${key}.wrongRole`);
      previews.value[role] = null;
      return;
    }
    previews.value[role] = preview;
    servers.value[role] = preview.servers.some(
      (server) => server.index === preferred,
    )
      ? preferred
      : preview.servers[0]?.index;
  } catch (error_) {
    if (sourceRequests[role] === controller && !controller.signal.aborted)
      error.value = describeFailure(error_, $t(`${key}.failed`));
  } finally {
    if (sourceRequests[role] === controller) sourceLoading.value[role] = false;
  }
}
async function loadDomains(role: Role) {
  domainRequests[role]?.abort();
  domainChoices.value[role] = [];
  const server = servers.value[role];
  const digest = previews.value[role]?.asset.digest;
  if (server === undefined || !digest) return;
  const controller = new AbortController();
  domainRequests[role] = controller;
  try {
    const page = await browseEngineering(
      digest,
      {
        location: { kind: 'logical_devices', server },
        offset: 0,
        limit: pageSize.value,
      },
      controller.signal,
    );
    if (domainRequests[role] === controller && !controller.signal.aborted)
      domainChoices.value[role] = page.nodes.flatMap((node) =>
        node.declaration.kind === 'logical_device'
          ? [node.declaration.domain]
          : [],
      );
  } catch (error_) {
    if (domainRequests[role] === controller && !controller.signal.aborted)
      error.value = describeFailure(error_, $t(`${key}.failed`));
  }
}
async function importDeclaration(file: File) {
  if (!status.value?.sclImportAvailable) return false;
  if (file.size === 0 || file.size > status.value.maxInputBytes) {
    error.value = $t(`${key}.sizeRejected`, {
      bytes: status.value.maxInputBytes,
    });
    return false;
  }
  resetSource('declaration');
  const controller = new AbortController();
  sourceRequests.declaration = controller;
  sourceLoading.value.declaration = true;
  try {
    const asset = await uploadScl(file, controller.signal);
    if (sourceRequests.declaration !== controller || controller.signal.aborted)
      return false;
    digests.value.declaration = asset.digest;
    await loadSource('declaration');
  } catch (error_) {
    if (sourceRequests.declaration === controller && !controller.signal.aborted)
      error.value = describeFailure(error_, $t(`${key}.failed`));
  } finally {
    if (sourceRequests.declaration === controller)
      sourceLoading.value.declaration = false;
  }
  return false;
}
async function compare(offset = 0) {
  const [firstDomain, ...additionalDomains] = domains.value;
  if (
    firstDomain === undefined ||
    !ready.value ||
    servers.value.declaration === undefined ||
    servers.value.observation === undefined
  )
    return;
  const controller = new AbortController();
  comparisonRequest?.abort();
  comparisonRequest = controller;
  const current = generation;
  loading.value = true;
  error.value = '';
  try {
    const page = await compareEngineering(
      {
        declaration: {
          digest: digests.value.declaration,
          server: servers.value.declaration,
        },
        observation: {
          digest: digests.value.observation,
          server: servers.value.observation,
        },
        domains: [firstDomain, ...additionalDomains],
        statuses: [...statuses.value],
        offset,
        limit: pageSize.value,
      },
      controller.signal,
    );
    if (
      current === generation &&
      comparisonRequest === controller &&
      !controller.signal.aborted
    )
      result.value = page;
  } catch (error_) {
    if (current === generation && !controller.signal.aborted)
      error.value = describeFailure(error_, $t(`${key}.failed`));
  } finally {
    if (current === generation && comparisonRequest === controller)
      loading.value = false;
  }
}
function evidenceText(
  evidence: ComparisonEvidence | null,
  reason: ComparisonReason,
): string {
  const unknown = $t(`${key}.unknown`);
  if (evidence === null) return $t(`${key}.absent`);
  switch (evidence.kind) {
    case 'boolean': {
      return evidence.value === null ? unknown : String(evidence.value);
    }
    case 'change_triggers': {
      return `dchg=${evidence.data_change}, qchg=${evidence.quality_change}, dupd=${evidence.data_update}`;
    }
    case 'data_set': {
      return $t(`${key}.membersCount`, { count: evidence.member_count });
    }
    case 'declaration_values': {
      return evidence.count === null
        ? unknown
        : $t(`${key}.valuesCount`, { count: evidence.count });
    }
    case 'dimensions': {
      return evidence.axes.length === 0
        ? $t(`${key}.scalar`)
        : evidence.axes
            .map((axis) => {
              const shape = `${axis.count ?? unknown} (packed=${axis.packed ?? unknown})`;
              const reference = axis.count_reference;
              return reference === null
                ? shape
                : `${shape} / ${$t(
                    'page.southward.channel.engineering.countReference',
                    {
                      name: reference.name,
                      resolution: $t(
                        `page.southward.channel.engineering.countResolution.${engineeringLabelKey(reference.resolution)}`,
                      ),
                    },
                  )}`;
            })
            .join(' × ');
    }
    case 'enumeration': {
      return `${evidence.type_id} / ${$t(`${key}.labelsCount`, { count: evidence.label_count })}`;
    }
    case 'member': {
      const name = evidence.variable.name;
      return `${name.kind === 'domain' ? `${name.domain}/${name.item}` : `${name.kind}:${name.item}`}${describeAccess(evidence.variable.alternate_access)}`;
    }
    case 'representation': {
      const definition = evidence.definition;
      if (definition.kind === 'data_object') return $t(`${key}.structure`);
      if (definition.kind === 'structure') return $t(`${key}.structure`);
      if (definition.kind === 'enumeration')
        return `Enum (${definition.type_id})`;
      const data = definition.data_type;
      return [
        data.name,
        data.width_bits === null ? '' : `${data.width_bits} bit`,
        data.wire_length === null
          ? ''
          : $t(
              `${key}.${data.wire_length < 0 ? 'maximumLength' : 'fixedLength'}`,
              { count: Math.abs(data.wire_length) },
            ),
        data.max_length === null
          ? ''
          : $t(`${key}.maximumLength`, { count: data.max_length }),
        data.exponent_width_bits === null
          ? ''
          : `exponent=${data.exponent_width_bits}`,
        data.binary_time_date === null ? '' : `date=${data.binary_time_date}`,
      ]
        .filter(Boolean)
        .join(' / ');
    }
    case 'text': {
      if (evidence.value === null) return unknown;
      if (evidence.value === '') return $t(`${key}.emptyText`);
      return evidence.value;
    }
    case 'report': {
      switch (reason) {
        case 'buffer_time': {
          return `${evidence.buffer_time_ms} ms`;
        }
        case 'configuration_revision': {
          return String(evidence.conf_rev);
        }
        case 'integrity_period': {
          return `${evidence.integrity_period_ms} ms`;
        }
        case 'report_data_set': {
          return evidence.data_set
            ? `${evidence.data_set.domain}/${evidence.data_set.logical_node}$${evidence.data_set.name}`
            : $t(`${key}.unconfigured`);
        }
        case 'report_id': {
          if (evidence.report_id === null) return unknown;
          if (evidence.report_id === '') return $t(`${key}.emptyText`);
          return evidence.report_id;
        }
        case 'report_kind': {
          return evidence.report_kind;
        }
        case 'report_options': {
          return Object.entries(evidence.options)
            .map(
              ([name, value]) =>
                `${engineeringLabelKey(name)}=${value ?? unknown}`,
            )
            .join(', ');
        }
        case 'report_triggers': {
          return Object.entries(evidence.triggers)
            .map(
              ([name, value]) =>
                `${engineeringLabelKey(name)}=${value ?? unknown}`,
            )
            .join(', ');
        }
        default: {
          return evidence.evidence.kind === 'declared'
            ? evidence.evidence.template_name
            : $t(`${key}.liveAllocationUnknown`);
        }
      }
    }
  }
}
function outcomeColor(value: ComparisonStatus) {
  return {
    agreement: 'green',
    conflict: 'red',
    declared_only: 'blue',
    observed_only: 'purple',
    unknown: 'gold',
  }[value];
}
</script>

<template>
  <Modal :title="$t(`${key}.title`)">
    <div class="space-y-4">
      <Alert type="info" show-icon :message="$t(`${key}.scopeNotice`)" />
      <Alert v-if="serviceAlert" v-bind="serviceAlert" show-icon />
      <Alert v-if="error" type="error" show-icon :message="error" />
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card
          v-for="role in roles"
          :key="role"
          :title="$t(`${key}.${role}`)"
          role="region"
          :aria-label="$t(`${key}.${role}`)"
        >
          <div class="space-y-3">
            <Input
              v-model:value="digests[role]"
              :aria-label="$t(`${key}.${role}Digest`)"
              :placeholder="$t(`${key}.digestPlaceholder`)"
              :maxlength="64"
            />
            <div class="flex flex-wrap gap-2">
              <Button
                :disabled="
                  !/^[a-f\d]{64}$/.test(digests[role]) || sourceLoading[role]
                "
                :loading="sourceLoading[role]"
                @click="loadSource(role)"
              >
                {{ $t(`${key}.load`) }}
              </Button>
              <Upload
                v-if="role === 'declaration'"
                :show-upload-list="false"
                :before-upload="importDeclaration"
                :disabled="
                  !status?.sclImportAvailable || sourceLoading.declaration
                "
              >
                <Button
                  :disabled="
                    !status?.sclImportAvailable || sourceLoading.declaration
                  "
                >
                  {{ $t(`${key}.import`) }}
                </Button>
              </Upload>
            </div>
            <template v-if="previews[role]?.asset.digest === digests[role]">
              <label :for="`${formId}-${role}-server`">{{
                $t(`${key}.${role}Server`)
              }}</label>
              <Select
                :id="`${formId}-${role}-server`"
                v-model:value="servers[role]"
                class="w-full"
                :options="
                  previews[role]?.servers.map((server) => ({
                    value: server.index,
                    label:
                      server.ied_name ??
                      $t(`${key}.unnamed`, { index: server.index }),
                  }))
                "
              />
              <div
                v-if="(previews[role]?.total_servers ?? 0) > pageSize"
                class="flex gap-2"
              >
                <Button
                  :disabled="!previews[role]?.offset || sourceLoading[role]"
                  @click="
                    loadSource(role, (previews[role]?.offset ?? 0) - pageSize)
                  "
                >
                  {{ $t(`${key}.previous`) }}
                </Button>
                <Button
                  :disabled="
                    (previews[role]?.offset ?? 0) + pageSize >=
                      (previews[role]?.total_servers ?? 0) ||
                    sourceLoading[role]
                  "
                  @click="
                    loadSource(role, (previews[role]?.offset ?? 0) + pageSize)
                  "
                >
                  {{ $t(`${key}.next`) }}
                </Button>
              </div>
              <Descriptions :column="1" size="small">
                <DescriptionsItem :label="$t(`${key}.digest`)">
                  <span class="break-all font-mono text-xs">{{
                    previews[role]?.asset.digest
                  }}</span>
                </DescriptionsItem>
                <DescriptionsItem
                  v-if="previews[role]?.asset.source.kind === 'mms'"
                  :label="$t(`${key}.captureTime`)"
                >
                  {{ previews[role]?.asset.source.completed_at }}
                </DescriptionsItem>
                <DescriptionsItem
                  v-if="previews[role]?.asset.source.kind === 'mms'"
                  :label="$t(`${key}.captureRevision`)"
                >
                  {{ previews[role]?.asset.source.configuration_revision }}
                </DescriptionsItem>
                <DescriptionsItem
                  v-if="previews[role]?.asset.source.kind === 'mms'"
                  :label="
                    $t('page.southward.channel.engineering.captureDeclarations')
                  "
                >
                  <span
                    v-if="
                      previews[role].asset.source.declarations.kind ===
                      'unrecorded'
                    "
                  >
                    {{
                      $t(
                        'page.southward.channel.engineering.captureDeclarationsUnrecorded',
                      )
                    }}
                  </span>
                  <span v-else class="break-all text-xs">
                    {{
                      $t(
                        'page.southward.channel.engineering.captureDeclarationsRecorded',
                      )
                    }}
                    /
                    {{
                      previews[role].asset.source.declarations.snapshot_digest
                    }}
                  </span>
                </DescriptionsItem>
              </Descriptions>
            </template>
          </div>
        </Card>
      </div>
      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div class="space-y-2">
          <label :for="`${formId}-domains`">{{ $t(`${key}.domains`) }}</label>
          <Select
            :id="`${formId}-domains`"
            class="w-full"
            v-model:value="domains"
            mode="tags"
            :placeholder="$t(`${key}.domains`)"
            :options="options"
            :max-tag-count="8"
          />
        </div>
        <div class="space-y-2">
          <label :for="`${formId}-statuses`">{{ $t(`${key}.filter`) }}</label>
          <Select
            :id="`${formId}-statuses`"
            class="w-full"
            v-model:value="statuses"
            mode="multiple"
            :placeholder="$t(`${key}.allOutcomes`)"
            :options="
              outcomes.map((value) => ({
                value,
                label: $t(`${key}.statuses.${engineeringLabelKey(value)}`),
              }))
            "
          />
        </div>
      </div>
      <Button
        type="primary"
        :disabled="!ready || loading"
        :loading="loading"
        @click="compare(0)"
      >
        {{ $t(`${key}.run`) }}
      </Button>
      <Card
        :title="$t(`${key}.results`)"
        role="region"
        :aria-label="$t(`${key}.results`)"
        :aria-busy="loading"
      >
        <template v-if="result">
          <div class="mb-4 flex flex-wrap items-center gap-2">
            <Tag
              v-for="outcome in outcomes"
              :key="outcome"
              :color="outcomeColor(outcome)"
            >
              {{ $t(`${key}.statuses.${engineeringLabelKey(outcome)}`) }}:
              {{ result.summary[outcome] }}
            </Tag>
            <span>{{
              $t(`${key}.totalFacts`, { count: result.total_facts })
            }}</span>
          </div>
          <Table
            :columns="columns"
            :data-source="rows"
            row-key="rowKey"
            size="small"
            :pagination="false"
            :scroll="{ x: 1060 }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'location'">
                <div class="break-all font-mono text-xs">
                  {{
                    [
                      record.location.domain,
                      record.location.logical_node,
                      record.location.functional_constraint,
                      record.location.path.join('.'),
                    ]
                      .filter(Boolean)
                      .join(' / ')
                  }}
                </div>
                <div v-if="record.location.member_index !== null">
                  {{
                    $t(`${key}.slot`, { index: record.location.member_index })
                  }}
                </div>
              </template>
              <template v-else-if="column.key === 'reason'">
                {{ $t(`${key}.reasons.${engineeringLabelKey(record.reason)}`) }}
              </template>
              <template v-else-if="column.key === 'status'">
                <Tag :color="outcomeColor(record.status)">
                  {{
                    $t(`${key}.statuses.${engineeringLabelKey(record.status)}`)
                  }}
                </Tag>
              </template>
              <div v-else class="whitespace-pre-wrap break-all text-xs">
                {{
                  evidenceText(
                    column.key === 'declaration'
                      ? record.declaration
                      : record.observation,
                    record.reason,
                  )
                }}
              </div>
            </template>
          </Table>
          <div class="mt-4 flex items-center justify-end gap-3">
            <span>{{
              $t(`${key}.page`, {
                start: result.findings.length > 0 ? result.offset + 1 : 0,
                end: result.offset + result.findings.length,
                total: result.total,
              })
            }}</span>
            <Button
              :disabled="result.offset === 0 || loading"
              @click="compare(Math.max(0, result.offset - pageSize))"
            >
              {{ $t(`${key}.previous`) }}
            </Button>
            <Button
              :disabled="
                result.offset + result.findings.length >= result.total ||
                loading
              "
              @click="compare(result.offset + pageSize)"
            >
              {{ $t(`${key}.next`) }}
            </Button>
          </div>
        </template>
        <Empty v-else :description="$t(`${key}.pending`)" />
      </Card>
    </div>
  </Modal>
</template>
