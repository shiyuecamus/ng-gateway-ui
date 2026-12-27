<script setup lang="ts">
import type { CommissioningAccessRequest } from '#/api/generated/commissioning-access-request';
import type { CommissioningAccessView } from '#/api/generated/commissioning-access-view';
import type { EditRule } from '#/views/southward/commissioning/feedback';

import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Form,
  FormItem,
  Input,
  Modal,
  Select,
  Tag,
} from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';
import { feedback, rule } from '#/views/southward/commissioning/feedback';
import Conditions from '#/views/southward/commissioning/feedback.vue';
import { object, summary, tr } from '#/views/southward/commissioning/workspace';

const props = defineProps<{
  address: CommissioningAccessRequest;
  revision: string;
}>();
const target = props.address;
const baseline = shallowRef<CommissioningAccessView>();
const applications = ref<number[]>([]);
const rules = ref<EditRule[]>([]);
const reason = ref('');
const replace = ref(false);
const accepted = ref(false);
const pending = ref(false);
const open = ref(false);
const fault = ref('');
const updated = ref(false);
const lifetime = new AbortController();
let load: AbortController | undefined;
const action = target.operation === 'action';
const original = computed(
  () =>
    baseline.value?.applications
      .filter((item) => item.granted)
      .map((item) => item.id) ?? [],
);
const excluded = computed(() =>
  original.value.filter((id) => !applications.value.includes(id)),
);
const added = computed(() =>
  applications.value.filter((id) => !original.value.includes(id)),
);
const ready = computed(
  () =>
    baseline.value &&
    !pending.value &&
    accepted.value &&
    reason.value.trim() &&
    applications.value.length <= 128 &&
    (added.value.length > 0 || excluded.value.length > 0 || replace.value) &&
    (!baseline.value.feedback_stale ||
      replace.value ||
      applications.value.length === 0),
);
const names = computed(() =>
  baseline.value?.applications.map((row) => ({
    value: row.id,
    label: `${row.name} · #${row.id} · v${row.revision}`,
  })),
);
function reload(record: CommissioningAccessView) {
  if (
    record.channel_id !== target.channel_id ||
    record.device_id !== target.device_id ||
    record.operation !== target.operation ||
    record.target_id !== target.target_id ||
    record.revision !== props.revision
  )
    throw new Error(tr('stale'));
  baseline.value = record;
  applications.value = [...original.value];
  rules.value = record.feedback.map((binding) =>
    rule(action, object(binding).rule),
  );
  replace.value = false;
  accepted.value = false;
  reason.value = '';
}
async function fetch() {
  if (pending.value) return;
  const controller = new AbortController();
  load?.abort();
  load = controller;
  pending.value = true;
  open.value = true;
  baseline.value = undefined;
  fault.value = '';
  updated.value = false;
  try {
    const row = await commissioning.access(target, controller.signal);
    if (!controller.signal.aborted) reload(row);
  } catch (error) {
    if (!controller.signal.aborted) fault.value = summary(error);
  } finally {
    if (controller === load) pending.value = false;
  }
}
function dismiss() {
  if (pending.value) return;
  open.value = false;
  baseline.value = undefined;
}
async function submit() {
  const current = baseline.value;
  if (!ready.value || !current || !open.value) return;
  pending.value = true;
  fault.value = '';
  try {
    const result = await commissioning.grant({
      ...target,
      expected_digest: current.digest,
      applications: applications.value.toSorted((a, b) => a - b),
      feedback: replace.value ? feedback(rules.value) : undefined,
      reason: reason.value.trim(),
    });
    if (lifetime.signal.aborted) return;
    reload(result);
    updated.value = true;
    open.value = false;
    baseline.value = undefined;
  } catch (error) {
    if (!lifetime.signal.aborted) {
      fault.value = summary(error);
      accepted.value = false;
    }
  } finally {
    pending.value = false;
  }
}
onBeforeUnmount(() => {
  lifetime.abort();
  load?.abort();
});
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <Button data-testid="manage-access" :disabled="pending" @click="fetch">
      {{ tr('manageAccess') }}
    </Button>
    <Tag v-if="updated" color="green">{{ tr('accessUpdated') }}</Tag>
    <Modal
      :open="open"
      :title="tr('manageAccess')"
      :ok-text="tr('saveAccess')"
      :cancel-text="tr('cancel')"
      :mask-closable="false"
      :ok-button-props="{ disabled: !ready, danger: true }"
      :confirm-loading="pending"
      :closable="!pending"
      :width="640"
      @ok="submit"
      @cancel="dismiss"
    >
      <Alert v-if="fault" class="mb-3" show-icon type="error" :message="fault">
        <template #action>
          <Button :disabled="pending" @click="fetch">
            {{ tr('reload') }}
          </Button>
        </template>
      </Alert>
      <Form v-if="baseline" :disabled="pending" layout="vertical">
        <h3 class="mb-2 font-semibold">
          {{ baseline.name }} · #{{ target.target_id }} · {{ tr('desired') }}
          {{ baseline.revision }}
        </h3>
        <Alert class="mb-3" show-icon type="info" :message="tr('grantScope')" />
        <FormItem :label="tr('downlinkApps')">
          <Select
            v-model:value="applications"
            mode="multiple"
            show-search
            option-filter-prop="label"
            allow-clear
            :options="names"
            :aria-label="tr('downlinkApps')"
            :placeholder="tr('localOnly')"
            @change="accepted = false"
          />
        </FormItem>
        <p class="mb-3">
          {{
            tr('grantChanges', {
              add: added.join(', ') || '—',
              remove: excluded.join(', ') || '—',
            })
          }}
        </p>
        <Alert
          v-if="baseline.feedback_stale"
          type="warning"
          show-icon
          :message="tr('staleFeedback')"
          class="mb-3"
        />
        <Checkbox v-model:checked="replace" @change="accepted = false">
          {{ tr('replaceFeedback') }}
        </Checkbox>
        <Conditions v-if="replace" v-model="rules" :action="action" />
        <div v-else class="my-3">
          <p v-if="rules.length === 0" class="text-muted-foreground">
            {{ tr('noFeedback') }}
          </p>
          <p v-for="item in rules" :key="item.point">
            {{ item.point }} · {{ tr(`expectation.${item.kind}`) }}
            {{ item.argument || item.literal }} · {{ item.stable }} /
            {{ item.timeout }} ms
          </p>
        </div>
        <FormItem :label="tr('basis')">
          <Input
            v-model:value="reason"
            :aria-label="tr('basis')"
            :maxlength="512"
            data-testid="access-reason"
          />
        </FormItem>
        <Checkbox v-model:checked="accepted" data-testid="access-confirm">
          {{ tr('grantConsent') }}
        </Checkbox>
      </Form>
    </Modal>
  </div>
</template>
