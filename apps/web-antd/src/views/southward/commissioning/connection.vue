<script setup lang="ts">
import type { CertificatePreviewView } from '#/api/generated/certificate-view';
import type { DraftDevice } from '#/api/generated/commissioning-draft-view';
import type {
  ChannelCreateRequest,
  JsonValue,
} from '#/api/generated/commissioning-update-request';
import type { DeviceDetailView } from '#/api/generated/device-list-view';

import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
} from 'vue';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Form,
  FormItem,
  Input,
  InputNumber,
  Select,
  Tag,
  Textarea,
} from 'ant-design-vue';

import { previewCertificate } from '#/api/core/certificate';
import { getSubDevicesById } from '#/api/core/channel';
import { commissioning } from '#/api/core/commissioning';
import { requestId } from '#/shared/request-id';

import { object, titles, tr, useSession } from './workspace';

const { draft, deviceRef, options, run, locked, refresh, go, report } =
  useSession();
const initial = draft.value.channel;
const protocol = draft.value.protocol;
const drivers = options.drivers.filter((row) => row.protocol === protocol);
const targets = options.targets.filter((row) => row.protocol === protocol);
const selected = ref<string>();
const available = shallowRef<DeviceDetailView[]>([]);
const config = object(initial?.driver_config);
const transport = object(config.transport);
const trust = Array.isArray(config.trustedServerCerts)
  ? config.trustedServerCerts.join('\n')
  : '';
const text = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;
const number = (value: unknown, fallback: number) =>
  typeof value === 'number' ? value : fallback;
const name = ref(initial?.name ?? '');
const driver = ref(initial?.driver_id ?? drivers.at(0)?.id);
const status = ref(initial?.status === 0);
const host = ref(text(protocol === 'iec104' ? config.host : transport.host));
const port = ref(
  number(
    protocol === 'iec104' ? config.port : transport.port,
    protocol === 'iec104' ? 2404 : 102,
  ),
);
const url = ref(text(config.url, 'opc.tcp://'));
const server = ref(text(config.serverUri));
const securityPolicy = ref(number(config.securityPolicy, 0));
const securityMode = ref(number(config.securityMode, 1));
const certificates = ref(trust);
const application = ref(
  text(config.applicationUri, `urn:ng:client:${draft.value.draft_id}`),
);
const user = ref(text(object(config.auth).kind, 'anonymous'));
const localKey = ref(text(object(config.auth).credentialRef));
const acceptedClient = ref(text(config.clientCertificateSha256));
const uploaded = shallowRef<CertificatePreviewView>();
const choosing = ref(false);
const trustedInput = ref<HTMLInputElement>();
const loginKinds = ['anonymous', 'userPassword', 'certificate', 'issuedToken'];
const pinStatus = computed(() => {
  const info = uploaded.value;
  if (!info) return false;
  return (
    info.valid_now &&
    info.application_uris.length > 0 &&
    (!server.value.trim() ||
      info.application_uris.includes(server.value.trim()))
  );
});
async function viewCertificate(event: Event) {
  const element = event.currentTarget as HTMLInputElement;
  const file = element.files?.[0];
  element.value = '';
  if (!file || choosing.value || locked.value) return;
  uploaded.value = undefined;
  choosing.value = true;
  try {
    const evidence = await previewCertificate(file);
    if (!controller.signal.aborted) uploaded.value = evidence;
  } catch (error) {
    if (!controller.signal.aborted) report(error);
  } finally {
    choosing.value = false;
  }
}
function pin() {
  const info = uploaded.value;
  if (!pinStatus.value || !info || locked.value) return;
  certificates.value = info.der_base64;
  if (!server.value.trim() && info.application_uris.length === 1)
    server.value = info.application_uris[0] ?? '';
  uploaded.value = undefined;
}
const period = ref(initial?.period ?? 1000);
const polling = ref(initial?.collection_type === 1);
const always = ref(initial?.report_type === 1);
const general = ref(config.autoStartupGeneralInterrogation === true);
const counter = ref(config.autoStartupCounterInterrogation === true);
const sampling = ref(number(config.samplingIntervalMs, 500));
const publishing = ref(number(config.publishingIntervalMs, 500));
const depth = ref(number(config.monitoredQueueSize, 1));
const channelEditable = computed(
  () =>
    !draft.value.channel_id && !draft.value.engineering_source && !locked.value,
);
const device = reactive({ name: '', type: '', ca: 1, domain: '' });
const advanced = ref(JSON.stringify(initial?.driver_config ?? {}, null, 2));
const transportMode = ref(transport.kind === 'tls' ? 'tls' : 'tcp');
const association = ref(
  JSON.stringify(
    config.association ?? {
      callingTransport: '0001',
      calledTransport: '0001',
      callingSession: '0001',
      calledSession: '0001',
      callingPresentation: '00000001',
      calledPresentation: '00000001',
    },
    null,
    2,
  ),
);
const tls = ref(JSON.stringify(transport.security ?? {}, null, 2));
const policies = [
  { value: 0, label: 'None' },
  { value: 3, label: 'Basic256Sha256' },
  { value: 4, label: 'Aes128_Sha256_RsaOaep' },
  { value: 5, label: 'Aes256_Sha256_RsaPss' },
];
const controller = new AbortController();
const canAdd = computed(() => !draft.value.device_id && !locked.value);
const unbound = computed(() =>
  available.value.filter(
    (row) => !draft.value.devices.some((d) => d.device_id === row.id),
  ),
);
const existing = ref<number>();
onMounted(async () => {
  if (!draft.value.channel_id) return;
  try {
    available.value = await getSubDevicesById(
      draft.value.channel_id,
      {},
      controller.signal,
    );
  } catch (error) {
    if (!controller.signal.aborted) report(error);
  }
});
onBeforeUnmount(() => controller.abort());

function applyLab(endpoint: string) {
  if (protocol === 'opcua') {
    url.value = `opc.tcp://${endpoint}/`;
    server.value = '';
    return;
  }
  const at = endpoint.lastIndexOf(':');
  host.value = endpoint.slice(0, at).replaceAll(/^\[|\]$/g, '');
  port.value = Number(endpoint.slice(at + 1));
  if (protocol === 'iec61850')
    transportMode.value = targets.find((t) => t.endpoint === endpoint)
      ?.requires_mms_tls
      ? 'tls'
      : 'tcp';
}

function parsed(value: string): Record<string, JsonValue> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new Error(tr('objectExpected'));
  return parsed as Record<string, JsonValue>;
}

function connection(): ChannelCreateRequest {
  if (!driver.value || !name.value.trim()) throw new Error(tr('requirements'));
  const fields = parsed(advanced.value);
  const mode =
    protocol === 'iec61850' || (protocol === 'opcua' && polling.value) ? 1 : 0;
  switch (protocol) {
    case 'iec104': {
      if (!host.value.trim()) throw new Error(tr('addressRequired'));
      Object.assign(fields, {
        host: host.value.trim(),
        port: port.value,
        autoStartupGeneralInterrogation: general.value,
        autoStartupCounterInterrogation: counter.value,
      });
      break;
    }
    case 'iec61850': {
      if (!host.value.trim()) throw new Error(tr('addressRequired'));
      const route = {
        kind: transportMode.value,
        host: host.value.trim(),
        port: port.value,
        ...(transportMode.value === 'tls'
          ? { security: parsed(tls.value) }
          : {}),
      };
      Object.assign(fields, {
        protocol: 'mms',
        transport: route,
        association: parsed(association.value),
      });
      break;
    }
    case 'opcua': {
      const address = new URL(url.value);
      if (
        address.protocol !== 'opc.tcp:' ||
        !address.hostname ||
        address.username ||
        address.password ||
        address.search ||
        address.hash
      )
        throw new Error(tr('addressRequired'));
      if ((securityMode.value === 1) !== (securityPolicy.value === 0))
        throw new Error(tr('securityPair'));
      if (securityMode.value !== 1 && !certificates.value.trim())
        throw new Error(tr('trustRequired'));
      const trusted = certificates.value.trim()
        ? certificates.value
            .trim()
            .split(/\s*(?=-----BEGIN CERTIFICATE-----)/)
            .filter(Boolean)
        : [];
      if (
        user.value !== 'anonymous' &&
        (securityMode.value !== 3 ||
          trusted.length !== 1 ||
          !server.value.trim() ||
          !/^[0-9a-f]{64}$/u.test(localKey.value.trim()))
      )
        throw new Error(tr('profileNeeded'));
      const auth =
        user.value === 'anonymous'
          ? { kind: user.value }
          : { kind: user.value, credentialRef: localKey.value.trim() };
      if (!application.value.trim()) throw new Error(tr('clientUriRequired'));
      if (uploaded.value) throw new Error(tr('chooseCertificate'));
      delete fields.clientCertificateSha256;
      if (
        acceptedClient.value &&
        securityMode.value !== 1 &&
        config.applicationUri === application.value.trim()
      ) {
        fields.clientCertificateSha256 = acceptedClient.value;
      }
      Object.assign(fields, {
        url: url.value.trim(),
        applicationName: fields.applicationName ?? 'NG Gateway',
        applicationUri: application.value.trim(),
        serverUri: server.value.trim() || null,
        auth,
        securityPolicy: securityPolicy.value,
        securityMode: securityMode.value,
        trustedServerCerts: trusted,
        samplingIntervalMs: sampling.value,
        publishingIntervalMs: publishing.value,
        monitoredQueueSize: depth.value,
      });
      break;
    }
  }
  return {
    driver_id: driver.value,
    name: name.value.trim(),
    driver_config: fields,
    status: status.value ? 0 : 1,
    period: mode ? period.value : null,
    collection_type: mode,
    report_type: always.value ? 1 : 0,
    connection_policy: initial?.connection_policy ?? {
      connect_timeout_ms: '5000',
      read_timeout_ms: '5000',
      write_timeout_ms: '5000',
    },
  };
}

async function save() {
  await run(async () => {
    if (!channelEditable.value && draft.value.channel_id)
      throw new Error(tr('stale'));
    const data = connection();
    await commissioning.update(draft.value.draft_id, {
      channel: data,
      expected_draft_rev: draft.value.draft_rev,
    });
    await refresh();
    go('sources');
  });
}

async function setDevices(devices: DraftDevice[]) {
  await commissioning.update(draft.value.draft_id, {
    devices,
    expected_draft_rev: draft.value.draft_rev,
  });
  await refresh();
}
async function addDevice() {
  await run(async () => {
    const row = unbound.value.find((item) => item.id === existing.value);
    if (
      !row &&
      (!device.name.trim() ||
        !device.type.trim() ||
        (protocol === 'iec61850' && !device.domain.trim()))
    )
      throw new Error(tr('deviceRequired'));
    const local_ref = row ? `device-${row.id}` : requestId();
    const next: DraftDevice = row
      ? {
          local_ref,
          device_id: row.id,
          name: row.device_name,
          device_type: row.device_type,
          driver_config: row.driver_config,
        }
      : {
          local_ref,
          device_id: null,
          name: device.name.trim(),
          device_type: device.type.trim(),
          driver_config: {
            iec104: { ca: device.ca },
            iec61850: { logicalDevice: device.domain.trim() },
            opcua: {},
          }[protocol],
        };
    await setDevices([...draft.value.devices, next]);
    deviceRef.value = local_ref;
    existing.value = undefined;
    device.name = '';
    device.domain = '';
  });
}
function describe(row: DraftDevice) {
  const parameters = object(row.driver_config);
  if (protocol === 'iec104') return `${row.device_type} · CA ${parameters.ca}`;
  if (protocol === 'iec61850')
    return `${row.device_type} · ${parameters.logicalDevice}`;
  return row.device_type;
}
</script>

<template>
  <div
    class="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]"
  >
    <Card :title="tr('connectionSettings')">
      <template #extra>
        <Tag color="blue">{{ titles[protocol] }}</Tag>
      </template>
      <Alert
        v-if="draft.channel_id"
        show-icon
        :message="
          tr('installedConnection', {
            id: draft.channel_id,
            revision: draft.base_revision ?? '—',
          })
        "
        :description="tr('installedHint')"
      />
      <Alert
        v-else-if="draft.engineering_source"
        type="info"
        :message="tr('mappingAttached')"
      />
      <template v-else>
        <Alert
          v-if="drivers.length === 0"
          show-icon
          type="info"
          :message="tr('offlineFirst')"
          class="mb-3"
        />
        <Form layout="vertical" :disabled="locked">
          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <FormItem :label="tr('channelName')">
              <Input
                v-model:value="name"
                :aria-label="tr('channelName')"
                data-testid="channel-name"
                :maxlength="256"
              />
            </FormItem>
            <FormItem :label="tr('driver')">
              <Select
                v-model:value="driver"
                :aria-label="tr('driver')"
                :options="
                  drivers.map((d) => ({
                    value: d.id,
                    label: `${d.name} · ${d.version}`,
                  }))
                "
              />
            </FormItem>
          </div>
          <FormItem v-if="targets.length > 0" :label="tr('approvedLab')">
            <Select
              v-model:value="selected"
              :aria-label="tr('approvedLab')"
              :options="
                targets.map((t) => ({ label: t.endpoint, value: t.endpoint }))
              "
              @change="(v) => applyLab(String(v))"
            />
          </FormItem>
          <template v-if="protocol === 'opcua'">
            <FormItem :label="tr('discoveryUrl')">
              <Input
                v-model:value="url"
                data-testid="ua-url"
                :aria-label="tr('discoveryUrl')"
              />
            </FormItem>
            <FormItem :label="tr('clientUri')">
              <Input
                data-testid="client-uri"
                v-model:value="application"
                :aria-label="tr('clientUri')"
                :maxlength="2048"
              />
            </FormItem>
            <FormItem :label="tr('applicationUri')">
              <Input
                v-model:value="server"
                :aria-label="tr('applicationUri')"
                :placeholder="tr('afterDiscovery')"
              />
            </FormItem>
            <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <FormItem :label="tr('securityPolicy')">
                <Select
                  v-model:value="securityPolicy"
                  data-testid="ua-policy"
                  :aria-label="tr('securityPolicy')"
                  :options="policies"
                />
              </FormItem>
              <FormItem :label="tr('securityMode')">
                <Select
                  data-testid="ua-mode"
                  v-model:value="securityMode"
                  :aria-label="tr('securityMode')"
                  :options="
                    ['None', 'Sign', 'SignAndEncrypt'].map((label, index) => ({
                      label,
                      value: index + 1,
                    }))
                  "
                />
              </FormItem>
            </div>
            <Alert
              v-if="securityPolicy === 0"
              type="warning"
              :message="tr('unencrypted')"
              class="mb-4"
              show-icon
            />
            <div v-else class="mb-4 space-y-3 rounded border p-3">
              <input
                ref="trustedInput"
                type="file"
                accept=".der,.cer,.crt,.pem"
                hidden
                data-testid="server-certificate"
                @change="viewCertificate"
              />
              <Button :loading="choosing" @click="trustedInput?.click()">
                {{ tr('checkCertificate') }}
              </Button>
              <div
                v-if="uploaded"
                class="space-y-2 break-all text-xs"
                data-testid="certificate-summary"
              >
                <strong>{{ uploaded.subject }}</strong>
                <p>
                  {{ tr('applicationUri') }} ·
                  {{ uploaded.application_uris.join(' · ') }}
                </p>
                <p>
                  {{
                    [...uploaded.dns_names, ...uploaded.ip_addresses].join(
                      ' · ',
                    )
                  }}
                </p>
                <p>{{ uploaded.not_before }} – {{ uploaded.not_after }}</p>
                <p>SHA-256 · {{ uploaded.sha256_hex }}</p>
                <Alert
                  v-if="!pinStatus"
                  type="error"
                  :message="tr('invalidCertificate')"
                />
                <p v-else>{{ tr('trustWarning') }}</p>
                <div class="flex flex-wrap gap-2">
                  <Button
                    size="small"
                    :disabled="!pinStatus"
                    data-testid="approve-server-certificate"
                    @click="pin"
                  >
                    {{ tr('pin') }}
                  </Button>
                  <Button size="small" @click="uploaded = undefined">
                    {{ tr('cancel') }}
                  </Button>
                </div>
              </div>
              <FormItem :label="tr('certificates')">
                <Textarea
                  v-model:value="certificates"
                  :aria-label="tr('certificates')"
                  :rows="3"
                />
              </FormItem>
              <p v-if="acceptedClient" class="break-all text-xs">
                {{ tr('clientIdentity') }} · {{ acceptedClient }}
              </p>
            </div>
            <FormItem :label="tr('loginMode')">
              <Select
                v-model:value="user"
                data-testid="ua-user"
                :aria-label="tr('loginMode')"
                :options="
                  loginKinds.map((value) => ({
                    label: tr(`auth.${value}`),
                    value,
                  }))
                "
              />
            </FormItem>
            <FormItem
              v-if="user !== 'anonymous'"
              :label="tr('localCredential')"
            >
              <Input
                v-model:value="localKey"
                data-testid="ua-reference"
                :maxlength="64"
                autocomplete="off"
                :aria-label="tr('localCredential')"
              />
              <p class="mt-1 text-xs text-muted-foreground">
                {{ tr('profileNeeded') }}
              </p>
            </FormItem>
            <Checkbox v-model:checked="polling">{{ tr('polling') }}</Checkbox>
            <div v-if="!polling" class="mt-4 grid grid-cols-3 gap-x-2">
              <FormItem :label="tr('sampleRate')">
                <InputNumber
                  v-model:value="sampling"
                  :min="0"
                  :precision="0"
                  class="w-full"
                />
              </FormItem>
              <FormItem :label="tr('publishRate')">
                <InputNumber
                  v-model:value="publishing"
                  :min="1"
                  :precision="0"
                  class="w-full"
                />
              </FormItem>
              <FormItem :label="tr('queueDepth')">
                <InputNumber
                  v-model:value="depth"
                  :min="1"
                  :precision="0"
                  class="w-full"
                />
              </FormItem>
            </div>
          </template>
          <template v-else>
            <div class="grid grid-cols-[minmax(0,1fr)_8rem] gap-x-4">
              <FormItem :label="tr('host')">
                <Input v-model:value="host" :aria-label="tr('host')" />
              </FormItem>
              <FormItem :label="tr('port')">
                <InputNumber
                  v-model:value="port"
                  :aria-label="tr('port')"
                  :min="1"
                  :max="65535"
                  :precision="0"
                  class="w-full"
                />
              </FormItem>
            </div>
            <template v-if="protocol === 'iec104'">
              <p class="mb-2 font-medium">{{ tr('formalOnly') }}</p>
              <Checkbox v-model:checked="general">
                {{ tr('startupGi') }}
              </Checkbox>
              <Checkbox v-model:checked="counter">
                {{ tr('startupCi') }}
              </Checkbox>
            </template>
            <template v-else>
              <FormItem :label="tr('transport')">
                <Select
                  v-model:value="transportMode"
                  :options="[
                    { value: 'tcp', label: 'TCP' },
                    { value: 'tls', label: 'TLS' },
                  ]"
                />
              </FormItem>
              <FormItem
                v-if="transportMode === 'tls'"
                :label="tr('tlsReferences')"
              >
                <Textarea v-model:value="tls" :rows="6" />
              </FormItem>
              <FormItem :label="tr('association')">
                <Textarea v-model:value="association" :rows="4" />
              </FormItem>
            </template>
          </template>
          <FormItem
            v-if="polling || protocol === 'iec61850'"
            class="mt-3"
            :label="tr('period')"
          >
            <InputNumber
              v-model:value="period"
              :min="1"
              :precision="0"
              class="w-full"
              :aria-label="tr('period')"
            />
          </FormItem>
          <details class="my-4">
            <summary class="cursor-pointer text-muted-foreground">
              {{ tr('advanced') }}
            </summary>
            <p class="my-2 text-xs text-muted-foreground">
              {{ tr('advancedHint') }}
            </p>
            <Textarea
              v-model:value="advanced"
              :rows="5"
              :aria-label="tr('advanced')"
            />
          </details>
          <div class="mb-5 flex flex-wrap gap-4">
            <Checkbox v-model:checked="always">{{ tr('always') }}</Checkbox>
            <Checkbox v-model:checked="status" data-testid="enable-on-commit">
              {{ tr('enable') }}
            </Checkbox>
          </div>
          <Button
            type="primary"
            :disabled="!driver || !name.trim() || locked"
            data-testid="save-connection"
            @click="save"
          >
            {{ tr('saveConnection') }}
          </Button>
        </Form>
      </template>
      <Button
        v-if="!channelEditable || protocol === 'iec61850'"
        class="mt-4"
        @click="go(protocol === 'iec61850' ? 'engineering' : 'sources')"
      >
        {{ tr('chooseSource') }}
      </Button>
    </Card>
    <Card :title="tr('devices')">
      <p class="mb-4 text-sm text-muted-foreground">{{ tr('deviceHint') }}</p>
      <div
        v-for="row in draft.devices"
        :key="row.local_ref"
        class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
      >
        <button
          class="min-w-0 text-left"
          type="button"
          @click="deviceRef = row.local_ref"
        >
          <strong class="break-words">
            {{ row.name }}
          </strong>
          <Tag v-if="deviceRef === row.local_ref" class="ml-2" color="blue">
            {{ tr('selected') }}
          </Tag>
          <div class="mt-1 text-xs text-muted-foreground">
            {{ describe(row) }}
          </div>
        </button>
        <Button
          v-if="canAdd"
          type="link"
          @click="
            run(() =>
              setDevices(
                draft.devices.filter(
                  (other) => other.local_ref !== row.local_ref,
                ),
              ),
            )
          "
        >
          {{ tr('unselect') }}
        </Button>
      </div>
      <Form v-if="canAdd" layout="vertical">
        <FormItem v-if="unbound.length > 0" :label="tr('existingDevice')">
          <Select
            v-model:value="existing"
            allow-clear
            show-search
            option-filter-prop="label"
            :options="
              unbound.map((row) => ({ value: row.id, label: row.device_name }))
            "
          />
        </FormItem>
        <template v-if="!existing">
          <FormItem :label="tr('deviceName')">
            <Input
              v-model:value="device.name"
              data-testid="device-name"
              :aria-label="tr('deviceName')"
            />
          </FormItem>
          <FormItem :label="tr('deviceType')">
            <Input v-model:value="device.type" :aria-label="tr('deviceType')" />
          </FormItem>
          <FormItem v-if="protocol === 'iec104'" :label="tr('ca')">
            <InputNumber
              v-model:value="device.ca"
              :aria-label="tr('ca')"
              :min="1"
              :max="65534"
              :precision="0"
              class="w-full"
            />
          </FormItem>
          <FormItem v-else-if="protocol === 'iec61850'" :label="tr('domain')">
            <Input v-model:value="device.domain" :aria-label="tr('domain')" />
          </FormItem>
        </template>
        <Button data-testid="add-device" @click="addDevice">
          {{ existing ? tr('useDevice') : tr('addDevice') }}
        </Button>
      </Form>
      <Button
        v-if="draft.sources.length > 0 && draft.devices.length > 0"
        type="link"
        class="mt-4"
        @click="go('selection')"
      >
        {{ tr('continueSelection') }}
      </Button>
    </Card>
  </div>
</template>
