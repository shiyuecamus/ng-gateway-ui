<script setup lang="ts">
import type { EntryView } from '#/api/generated/commissioning-entries-view';
import type {
  CommissioningSelectRequest,
  EditChoice,
  JsonValue,
} from '#/api/generated/commissioning-select-request';

import { computed, ref, shallowRef, watch } from 'vue';

import { DataType } from '@vben/types';
import { downloadFileFromBlob } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  Form,
  FormItem,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Tag,
  Textarea,
} from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';
import { requestId } from '#/shared/request-id';

import { feedback, rule } from './feedback';
import Conditions from './feedback.vue';
import InstalledPoint from './installed-point.vue';
import ObservedSample from './observed-sample.vue';
import { object, tr, useSession } from './workspace';

const props = defineProps<{
  batchPending: boolean;
  entry: EntryView;
  revision: string;
  sourceId: string;
}>();
const {
  draft,
  deviceRef,
  task,
  options,
  run,
  locked: workspaceLocked,
  busy,
  command,
  refresh,
  go,
} = useSession();
const locked = computed(() => workspaceLocked.value || props.batchPending);
const protocol = draft.value.protocol;
const entry = props.entry;
const raw = object(entry.configuration);
const signature = object(raw.signature);
const server = raw.serverUri ?? signature.server_uri;
const endpoint = raw.kind === 'endpoint';
const action = entry.purpose === 'action';
const eligible = !entry.unavailable && (entry.purpose === 'point' || action);
const existing = object(entry.selection);
const originalRecord = object(
  existing.write_binding ?? (action ? entry.configuration : undefined),
);
const originalEffect = object(originalRecord.effect);
const declared = raw.write ? object(raw.write) : undefined;
const saved = declared ?? originalRecord;
const oldDevice = draft.value.devices.find(
  (v) => v.local_ref === existing.device_ref,
);
const device = computed(() =>
  draft.value.devices.find((v) => v.local_ref === deviceRef.value),
);
const connected = computed(
  () =>
    !busy.value &&
    !props.batchPending &&
    task.value?.phase === 'connected' &&
    draft.value.draft_rev === task.value.draft_rev,
);
const client = object(raw.clientIdentity);
const clientHash =
  typeof client.sha256_hex === 'string' ? client.sha256_hex : undefined;
const bound = computed(
  () =>
    server === object(draft.value.channel?.driver_config).serverUri &&
    (!clientHash ||
      object(draft.value.channel?.driver_config).clientCertificateSha256 ===
        clientHash),
);
function exportClient() {
  if (!clientHash || typeof client.der_base64 !== 'string') return;
  const bytes = Uint8Array.from(
    atob(client.der_base64),
    (char) => char.codePointAt(0)!,
  );
  downloadFileFromBlob({
    source: new Blob([bytes], { type: 'application/pkix-cert' }),
    fileName: `opcua-client-${clientHash}.der`,
  });
}
const canBind = computed(
  () =>
    typeof server === 'string' &&
    !draft.value.channel_id &&
    draft.value.channel &&
    (!endpoint || raw.matchesConfiguration === true),
);
const exactDomain =
  typeof raw.logicalDevice === 'string' ? raw.logicalDevice : undefined;
const station =
  protocol === 'iec104' &&
  /^[1-9]\d{0,4}$/.test(entry.parent) &&
  Number(entry.parent) <= 65_534
    ? Number(entry.parent)
    : undefined;
const existingSource = computed(() =>
  draft.value.devices.find((d) => {
    const cfg = object(d.driver_config);
    return (
      (station !== undefined && cfg.ca === station) ||
      (protocol === 'iec61850' &&
        exactDomain !== undefined &&
        cfg.logicalDevice === exactDomain)
    );
  }),
);
const supported = computed(
  () =>
    !entry.unavailable &&
    !existingSource.value &&
    ((protocol === 'opcua' && ['branch', 'device'].includes(entry.purpose)) ||
      station !== undefined ||
      (protocol === 'iec61850' && !!exactDomain)),
);
const model = ref(entry.purpose === 'point' ? '' : entry.label);
const category = ref('');
const adding = ref(false);
const matching = ref<'add' | 'associate' | 'remove'>('add');
const installed = ref<number>();
const acknowledged = ref(false);
const name = ref(typeof existing.name === 'string' ? existing.name : '');
const key = ref(typeof existing.key === 'string' ? existing.key : '');
const type = shallowRef<NonNullable<EditChoice['data_type']> | undefined>(
  typeof existing.data_type === 'number'
    ? (existing.data_type as NonNullable<EditChoice['data_type']>)
    : undefined,
);
const types = Object.entries(DataType).map(([label, value]) => ({
  value,
  label,
}));
const priorUnit = object(existing.unit);
const unit = ref(typeof priorUnit.value === 'string' ? priorUnit.value : '');
const removeUnit = ref(priorUnit.kind === 'clear');
const scale = shallowRef<number | undefined>(
  object(existing.scale).value as number | undefined,
);
const offset = shallowRef<number | undefined>(
  object(existing.offset).value as number | undefined,
);
const clearScale = ref(object(existing.scale).kind === 'clear');
const clearOffset = ref(object(existing.offset).kind === 'clear');
const negative = ref(
  typeof existing.negate === 'boolean' ? Number(existing.negate) : undefined,
);
const defaultAccess = !entry.readable || action ? 1 : -1;
const input = ref(
  typeof existing.access === 'number' ? existing.access : defaultAccess,
);
const authority = ref(originalEffect.kind === 'authority');
const effects = ref(
  Array.isArray(originalEffect.nodes) ? originalEffect.nodes.join('\n') : '',
);
const outputBytes = ref(
  typeof originalRecord.output_limit === 'number'
    ? originalRecord.output_limit
    : 4096,
);
const ioa = ref(typeof saved.ioa === 'number' ? saved.ioa : undefined);
const commandType = ref(
  typeof saved.typeId === 'number' ? saved.typeId : undefined,
);
const controlMode = ref(
  typeof saved.controlMode === 'string' ? saved.controlMode : undefined,
);
const mmsWrite = object(originalRecord.configuration);
const setpoint = ref(
  typeof mmsWrite.objectReference === 'string' ? mmsWrite.objectReference : '',
);
const constraint = ref(
  typeof mmsWrite.functionalConstraint === 'string'
    ? mmsWrite.functionalConstraint
    : undefined,
);
const rules = ref(
  Array.isArray(existing.feedback)
    ? existing.feedback.map((row) => rule(action, row))
    : [],
);
const applications = ref(
  Array.isArray(existing.applications) ? existing.applications.join(',') : '',
);
const canUpdate = computed(
  () =>
    !locked.value &&
    device.value &&
    (!action || options.controls) &&
    (!controlled.value || options.controls),
);
const controlled = computed(() => matching.value === 'add' && input.value > 0);
const modes = computed(() => {
  const values: number[] = [];
  if (entry.readable) values.push(-1, 0);
  if (options.controls) {
    if (entry.writable && (!entry.readable || protocol === 'opcua'))
      values.push(1);
    if (
      entry.readable &&
      (entry.writable ||
        protocol === 'iec104' ||
        (protocol === 'iec61850' && raw.kind === 'read' && !entry.sample))
    )
      values.push(2);
  }
  return values.map((value) => ({
    value,
    label: tr(value === -1 ? 'readDefault' : `access.${value}`),
  }));
});
const intents = computed(() => {
  const values = ['add'];
  if (!action && device.value?.device_id) {
    if (entry.readable) values.push('associate');
    values.push('remove');
  }
  return values.map((value) => ({ value, label: tr(`intent.${value}`) }));
});
const commandOptions = ['direct', 'selectBeforeOperate'].map((value) => ({
  value,
  label: tr(value),
}));
const priorIntent = object(existing.intent).kind;
const needConfirmation = computed(
  () => matching.value !== 'add' || controlled.value || !!entry.selection,
);
const proposed = computed(() =>
  matching.value === 'add'
    ? tr(action ? 'stageMethod' : 'saveChoice')
    : tr(`intent.${matching.value}`),
);

watch(deviceRef, () => {
  matching.value = 'add';
  installed.value = undefined;
});
watch(
  [
    deviceRef,
    matching,
    installed,
    input,
    authority,
    effects,
    ioa,
    controlMode,
    commandType,
    setpoint,
    constraint,
    applications,
  ],
  () => {
    acknowledged.value = false;
  },
);

async function attach() {
  const target = draft.value.channel;
  if (!target || typeof server !== 'string' || locked.value || !canBind.value)
    return;
  const config = target.driver_config;
  if (!config || typeof config !== 'object' || Array.isArray(config)) return;
  const channel = {
    ...target,
    driver_config: {
      ...config,
      serverUri: server,
      ...(clientHash ? { clientCertificateSha256: clientHash } : {}),
    },
  };
  await run(async () => {
    await commissioning.update(draft.value.draft_id, {
      expected_draft_rev: props.revision,
      channel,
    });
    await refresh();
  });
}

async function createDevice() {
  if (
    !supported.value ||
    locked.value ||
    !model.value.trim() ||
    !category.value.trim()
  )
    return;
  const local_ref = requestId();
  const driver_config = {
    iec104: { ca: station },
    iec61850: { logicalDevice: exactDomain },
    opcua: {},
  }[protocol];
  const devices = [
    ...draft.value.devices,
    {
      local_ref,
      name: model.value.trim(),
      device_type: category.value.trim(),
      driver_config,
      device_id: null,
    },
  ];
  await run(async () => {
    await commissioning.update(draft.value.draft_id, {
      expected_draft_rev: props.revision,
      devices,
    });
    await refresh();
    deviceRef.value = local_ref;
  });
}

function binding(): JsonValue | undefined {
  if (action) {
    const nodes = effects.value
      .split('\n')
      .map((value) => value.trim())
      .filter(Boolean);
    if (
      !authority.value &&
      (nodes.length === 0 ||
        nodes.length > 128 ||
        new Set(nodes).size !== nodes.length)
    )
      throw new Error(tr('effectsNeeded'));
    return {
      effect: authority.value
        ? { kind: 'authority' }
        : { kind: 'nodes', nodes },
      output_limit: outputBytes.value,
    };
  }
  if (protocol === 'iec104') {
    if (ioa.value === undefined || !controlMode.value || !commandType.value)
      throw new Error(tr('commandNeeded'));
    return {
      ioa: ioa.value,
      typeId: commandType.value,
      controlMode: controlMode.value,
    };
  }
  if (protocol === 'iec61850' && raw.kind === 'read') {
    if (!setpoint.value.trim() || !constraint.value)
      throw new Error(tr('commandNeeded'));
    return {
      kind: 'parameterWrite',
      configuration: {
        objectReference: setpoint.value.trim(),
        functionalConstraint: constraint.value,
      },
    };
  }
}

function choice(): EditChoice {
  const edit: EditChoice = { device_ref: deviceRef.value };
  if (matching.value !== 'add') {
    if (!installed.value) throw new Error(tr('chooseExisting'));
    edit.existing_id = installed.value;
    return edit;
  }
  edit.name = name.value.trim() || undefined;
  edit.key = key.value.trim() || undefined;
  if (!action) {
    if (entry.data_type === null) edit.data_type = type.value;
    edit.unit = removeUnit.value ? null : unit.value.trim() || undefined;
    edit.negate = negative.value === undefined ? undefined : !!negative.value;
    edit.scale = clearScale.value ? null : (scale.value ?? undefined);
    edit.offset = clearOffset.value ? null : (offset.value ?? undefined);
  }
  if (input.value >= 0) edit.access_mode = input.value;
  if (controlled.value) {
    edit.write_binding = binding();
    edit.feedback = feedback(rules.value);
    const ids = applications.value.trim()
      ? applications.value.split(',').map((s) => Number(s.trim()))
      : [];
    if (
      ids.some((id) => !Number.isSafeInteger(id) || id < 1) ||
      new Set(ids).size !== ids.length
    )
      throw new Error(tr('applicationInvalid'));
    edit.applications = ids;
  }
  return edit;
}

async function select(clear: boolean) {
  if (
    locked.value ||
    (!clear &&
      (!canUpdate.value || (needConfirmation.value && !acknowledged.value)))
  )
    return;
  await run(async () => {
    const request: CommissioningSelectRequest = {
      expected_draft_rev: props.revision,
      source_id: props.sourceId,
      ordinals: [entry.ordinal],
      intent: clear ? 'clear' : matching.value,
      choice: clear ? undefined : choice(),
    };
    await commissioning.select(draft.value.draft_id, request);
    await refresh();
  });
}
</script>

<template>
  <aside
    class="min-w-0 space-y-3 rounded-lg border bg-card p-4"
    data-testid="binding"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="break-all font-semibold">{{ entry.label }}</h2>
      <Tag>{{ tr(`role.${entry.purpose}`) }}</Tag>
    </div>
    <div class="space-y-1 text-xs text-muted-foreground">
      <p v-if="entry.parent" class="break-all">
        {{ tr('parent') }} · {{ entry.parent }}
      </p>
      <code class="block break-all text-foreground">
        {{ entry.native_id }}
      </code>
      <span v-if="entry.key" class="block break-all">
        {{ tr(action ? 'commandKey' : 'pointKey') }} · {{ entry.key }}
      </span>
      <p v-if="entry.data_type !== null">
        {{ types.find((t) => t.value === entry.data_type)?.label }} ·
        {{ entry.unit || '—' }}
      </p>
    </div>
    <ObservedSample v-if="entry.sample" :sample="entry.sample" />
    <p v-else class="text-xs text-muted-foreground">{{ tr('noSample') }}</p>
    <div v-if="endpoint" class="space-y-2 break-all rounded border p-3 text-xs">
      <strong>{{ raw.url }}</strong>
      <p>{{ raw.policyUri }}</p>
      <p v-if="raw.certificateSha256">
        {{ tr('serverIdentity') }} · {{ raw.certificateSha256 }}
      </p>
      <p v-if="clientHash">{{ tr('clientIdentity') }} · {{ clientHash }}</p>
      <Button
        v-if="clientHash"
        size="small"
        data-testid="download-client"
        @click="exportClient"
      >
        {{ tr('getClientCertificate') }}
      </Button>
      <p>
        {{ tr('offeredTokens') }} ·
        {{
          Array.isArray(raw.userTokenTypes)
            ? raw.userTokenTypes.join(' · ')
            : '—'
        }}
      </p>
      <Alert
        :type="raw.matchesConfiguration ? 'info' : 'warning'"
        :message="
          tr(raw.matchesConfiguration ? 'endpointOffered' : 'endpointDifferent')
        "
      />
    </div>
    <details :open="action || !!entry.unavailable">
      <summary class="cursor-pointer text-sm">
        {{ tr(action ? 'signature' : 'original') }}
      </summary>
      <pre
        class="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs"
        v-text="JSON.stringify(entry.configuration, null, 2)"
      ></pre>
      <pre
        v-if="entry.sample"
        class="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs"
        v-text="JSON.stringify(entry.sample, null, 2)"
      ></pre>
    </details>
    <Alert
      v-if="entry.unavailable"
      type="warning"
      show-icon
      :message="tr('restricted')"
      :description="entry.unavailable"
    />
    <div v-if="protocol === 'opcua' && canBind" class="space-y-1">
      <p class="break-all text-xs">{{ tr('applicationUri') }} · {{ server }}</p>
      <Tag v-if="bound" color="green">{{ tr('bound') }}</Tag>
      <Popconfirm v-else :title="tr('bindConfirm')" @confirm="attach">
        <Button :disabled="locked" size="small" data-testid="bind-server">
          {{ tr('bindServer') }}
        </Button>
      </Popconfirm>
    </div>
    <Button
      v-if="
        connected &&
        task?.directory &&
        !entry.unavailable &&
        ['branch', 'device', 'point'].includes(entry.purpose)
      "
      data-testid="browse-child"
      @click="command({ operation: 'browse', parent: entry.native_id })"
    >
      {{ tr('children') }}
    </Button>
    <Button
      v-if="connected && task?.mms && exactDomain"
      data-testid="capture-domain"
      @click="command({ operation: 'mms', domains: [exactDomain] })"
    >
      {{ tr('capture') }}
    </Button>
    <Button
      v-if="
        existingSource &&
        existingSource.local_ref !== deviceRef &&
        !draft.device_id &&
        !draft.engineering_source
      "
      :disabled="locked"
      data-testid="matching-device"
      @click="deviceRef = existingSource.local_ref"
    >
      {{ tr('useKnownDevice', { name: existingSource.name }) }}
    </Button>
    <div
      v-else-if="supported && !draft.device_id && !draft.engineering_source"
      class="border-t pt-3"
    >
      <Button
        size="small"
        :disabled="locked"
        data-testid="new-device-from-entry"
        @click="adding = !adding"
      >
        {{ tr('createFrom') }}
      </Button>
      <Form v-if="adding" layout="vertical" class="mt-3" :disabled="locked">
        <FormItem :label="tr('deviceName')">
          <Input v-model:value="model" :aria-label="tr('deviceName')" />
        </FormItem>
        <FormItem :label="tr('deviceType')">
          <Input v-model:value="category" :aria-label="tr('deviceType')" />
        </FormItem>
        <Button
          size="small"
          :disabled="!model.trim() || !category.trim() || locked"
          @click="createDevice"
        >
          {{ tr('addDevice') }}
        </Button>
      </Form>
    </div>
    <div v-if="entry.selection" class="rounded-lg border p-2 text-sm">
      <div class="mb-2 font-medium text-green-600">
        {{ tr('selected') }} · {{ oldDevice?.name }} ·
        {{ tr(`intent.${priorIntent}`) }}
      </div>
      <details>
        <summary class="cursor-pointer text-xs">
          {{ tr('savedFields') }}
        </summary>
        <pre
          class="my-2 max-h-60 overflow-auto whitespace-pre-wrap break-all text-xs"
          v-text="JSON.stringify(entry.selection, null, 2)"
        ></pre>
      </details>
      <Button
        type="link"
        size="small"
        :disabled="locked"
        data-testid="unselect"
        @click="select(true)"
      >
        {{ tr('unselect') }}
      </Button>
    </div>
    <template v-if="eligible">
      <Button v-if="!device" @click="go('connection')">
        {{ tr('manageDevices') }}
      </Button>
      <Alert
        v-else-if="(action || !entry.readable) && !options.controls"
        type="warning"
        :message="tr('controlsRequired')"
      />
      <Form v-else layout="vertical" class="border-t pt-3" :disabled="locked">
        <p class="mb-3 text-sm font-medium">
          {{ tr('bindDevice') }} · {{ device.name }}
        </p>
        <FormItem v-if="intents.length > 1" :label="tr('decision')">
          <Select
            v-model:value="matching"
            :aria-label="tr('decision')"
            :options="intents"
          />
        </FormItem>
        <template v-if="matching !== 'add' && device.device_id">
          <Alert
            :message="
              tr(matching === 'remove' ? 'removeHelp' : 'associateHelp')
            "
            type="warning"
            show-icon
          />
          <InstalledPoint v-model="installed" :device="device.device_id" />
        </template>
        <template v-else>
          <FormItem :label="tr(action ? 'actionName' : 'pointName')">
            <Input
              v-model:value="name"
              :placeholder="entry.label"
              :aria-label="tr('rename')"
              :maxlength="256"
            />
          </FormItem>
          <FormItem :label="tr(action ? 'commandKey' : 'pointKey')">
            <Input
              v-model:value="key"
              :placeholder="entry.key ?? tr('keyRequired')"
              :aria-label="tr(action ? 'commandKey' : 'pointKey')"
              data-testid="business-key"
              :maxlength="256"
            />
          </FormItem>
          <template v-if="!action">
            <FormItem v-if="entry.data_type === null" :label="tr('dataType')">
              <Select
                v-model:value="type"
                :options="types"
                :aria-label="tr('dataType')"
              />
            </FormItem>
            <details class="mb-3">
              <summary class="mb-2 cursor-pointer">
                {{ tr('transform') }}
              </summary>
              <p class="mb-3 text-xs text-muted-foreground">
                {{ tr('preserve') }}
              </p>
              <FormItem :label="tr('unit')">
                <Input
                  v-model:value="unit"
                  :disabled="locked || removeUnit"
                  :placeholder="entry.unit ?? '—'"
                  :aria-label="tr('unit')"
                  :maxlength="64"
                />
                <Checkbox v-model:checked="removeUnit">
                  {{ tr('clearUnit') }}
                </Checkbox>
              </FormItem>
              <div class="grid grid-cols-2 gap-2">
                <FormItem :label="tr('scale')">
                  <InputNumber
                    v-model:value="scale"
                    :disabled="locked || clearScale"
                    class="w-full"
                    :aria-label="tr('scale')"
                  /><Checkbox v-model:checked="clearScale">
                    {{ tr('clear') }}
                  </Checkbox>
                </FormItem>
                <FormItem :label="tr('offset')">
                  <InputNumber
                    v-model:value="offset"
                    :disabled="locked || clearOffset"
                    class="w-full"
                    :aria-label="tr('offset')"
                  /><Checkbox v-model:checked="clearOffset">
                    {{ tr('clear') }}
                  </Checkbox>
                </FormItem>
              </div>
              <FormItem :label="tr('negate')">
                <Select
                  v-model:value="negative"
                  :options="[
                    { value: 0, label: tr('no') },
                    { value: 1, label: tr('yes') },
                  ]"
                  allow-clear
                  :placeholder="tr('retain')"
                  :aria-label="tr('negate')"
                />
              </FormItem>
            </details>
            <FormItem :label="tr('permissions')">
              <Select
                v-model:value="input"
                :options="modes"
                :aria-label="tr('permissions')"
                data-testid="binding-access"
              />
            </FormItem>
          </template>
          <div v-if="controlled">
            <Alert
              :message="tr('controlWarning')"
              type="warning"
              class="mb-3"
              show-icon
            />
            <template v-if="action">
              <Checkbox
                v-model:checked="authority"
                :disabled="locked || !!raw.effect"
                class="mb-3"
              >
                {{ tr('authority') }}
              </Checkbox>
              <FormItem v-if="!authority" :label="tr('effects')">
                <Textarea
                  v-model:value="effects"
                  :disabled="locked || !!raw.effect"
                  :aria-label="tr('effects')"
                  :rows="3"
                  data-testid="method-effects"
                />
              </FormItem>
              <FormItem :label="tr('outputLimit')">
                <InputNumber
                  v-model:value="outputBytes"
                  :disabled="locked || !!raw.effect"
                  :min="64"
                  :max="65536"
                  :precision="0"
                  class="w-full"
                  :aria-label="tr('outputLimit')"
                />
              </FormItem>
            </template>
            <template v-else-if="protocol === 'iec104'">
              <div class="grid grid-cols-2 gap-2">
                <FormItem :label="tr('writeIoa')">
                  <InputNumber
                    v-model:value="ioa"
                    :disabled="!!declared || locked"
                    :min="0"
                    :max="16777215"
                    :precision="0"
                    class="w-full"
                    :aria-label="tr('writeIoa')"
                  />
                </FormItem>
                <FormItem :label="tr('commandType')">
                  <InputNumber
                    v-model:value="commandType"
                    :disabled="!!declared || locked"
                    :min="1"
                    :max="255"
                    :precision="0"
                    class="w-full"
                    :aria-label="tr('commandType')"
                  />
                </FormItem>
              </div>
              <FormItem :label="tr('controlMode')">
                <Select
                  v-model:value="controlMode"
                  :disabled="!!declared || locked"
                  :options="commandOptions"
                  :aria-label="tr('controlMode')"
                />
              </FormItem>
            </template>
            <template
              v-else-if="protocol === 'iec61850' && raw.kind === 'read'"
            >
              <FormItem :label="tr('writeTarget')">
                <Input
                  v-model:value="setpoint"
                  :aria-label="tr('writeTarget')"
                />
              </FormItem>
              <FormItem label="FC">
                <Select
                  v-model:value="constraint"
                  :options="
                    ['SP', 'SV', 'CF'].map((value) => ({ value, label: value }))
                  "
                  aria-label="FC"
                />
              </FormItem>
            </template>
            <Conditions v-model="rules" :action="action" />
            <FormItem :label="tr('consumers')">
              <Input
                v-model:value="applications"
                :aria-label="tr('consumers')"
                :placeholder="tr('localOnly')"
              />
            </FormItem>
          </div>
        </template>
        <Checkbox
          v-if="needConfirmation"
          v-model:checked="acknowledged"
          class="mb-4"
          data-testid="binding-ack"
        >
          {{ tr('choiceConfirm') }}
        </Checkbox>
        <Button
          type="primary"
          data-testid="apply-binding"
          :disabled="
            !canUpdate ||
            (needConfirmation && !acknowledged) ||
            (matching !== 'add' && !installed)
          "
          @click="select(false)"
        >
          {{ proposed }}
        </Button>
      </Form>
    </template>
  </aside>
</template>
