<script setup lang="ts">
import type { ChannelOutcome } from '#/api/generated/commissioning-change-view';

import { computed, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Alert, Button, Card, Empty, Popconfirm, Tag } from 'ant-design-vue';

import { activateChannel, getChannelById } from '#/api/core/channel';
import { commissioning } from '#/api/core/commissioning';
import { requestId } from '#/shared/request-id';

import Verification from './verification.vue';
import { timestamp, tr, useSession } from './workspace';

const router = useRouter();
const session = useSession();
const { draft, result, options, reloadResult, report, busy, run, intent } =
  session;
const followId = requestId();
async function extend(row: ChannelOutcome) {
  if (!same(row) || !options.edit || busy.value) return;
  await run(async () => {
    const created = await commissioning.create({
      request_id: followId,
      channel_id: row.channel_id,
      protocol: draft.value.protocol,
      devices: [],
    });
    await router.push({
      path: '/southward/commissioning',
      query: {
        draft: created.draft_id,
        step:
          draft.value.protocol === 'iec61850' && draft.value.engineering_source
            ? 'engineering'
            : 'sources',
      },
    });
  });
}
const identity = computed(
  () => draft.value.change_id ?? intent.value?.change_id,
);
const allowed = shallowRef(new Set<number>());
const same = (row: ChannelOutcome) => row.target_revision === row.desired;
const applied = (row: ChannelOutcome) =>
  same(row) && row.state === 'active' && row.applied === row.target_revision;
const state = (row: ChannelOutcome) =>
  row.desired && !same(row) ? 'superseded' : (row.state ?? 'unknown');
watch(
  result,
  async (snapshot, _, cleanup) => {
    const controller = new AbortController();
    cleanup(() => controller.abort());
    allowed.value = new Set();
    if (!snapshot) return;
    if (
      snapshot.channels.some(
        (row) =>
          same(row) &&
          ['activating', 'confirming', 'pending'].includes(row.state ?? ''),
      )
    ) {
      const timeout = setTimeout(() => {
        if (!controller.signal.aborted)
          void run(() => reloadResult(snapshot.change_id));
      }, 1500);
      controller.signal.addEventListener('abort', () => clearTimeout(timeout), {
        once: true,
      });
    }
    for (const row of snapshot.channels) {
      if (!same(row) || (row.state !== 'failed' && row.state !== 'blocked'))
        continue;
      try {
        const target = await getChannelById(row.channel_id, controller.signal);
        if (controller.signal.aborted) return;
        if (
          target.can_activate &&
          target.configuration?.desired_revision === row.target_revision
        ) {
          allowed.value = new Set([row.channel_id, ...allowed.value]);
        }
      } catch (error) {
        if (!controller.signal.aborted) report(error);
      }
    }
  },
  { immediate: true },
);

async function retry(row: ChannelOutcome) {
  const id = identity.value;
  if (!id || !allowed.value.has(row.channel_id) || !same(row)) return;
  await run(async () => {
    try {
      await activateChannel(
        row.channel_id,
        row.target_revision,
        row.state === 'blocked' ? 'confirm' : 'reconnect',
      );
    } finally {
      await reloadResult(id);
    }
  });
}
function lookup() {
  const id = identity.value;
  if (id) void run(() => reloadResult(id));
}
</script>

<template>
  <div class="space-y-4" data-testid="outcome">
    <Card v-if="!result">
      <Empty
        :description="
          tr(options.publish ? 'pendingReceipt' : 'resultRestricted')
        "
      >
        <Button
          v-if="options.publish"
          :disabled="busy || !identity"
          @click="lookup"
        >
          {{ tr('lookup') }}
        </Button>
      </Empty>
    </Card>
    <template v-else>
      <Alert
        type="success"
        show-icon
        :message="tr('committed', { time: timestamp(result.committed_ms) })"
      >
        <template #description>
          <code class="break-all">{{ result.change_id }}</code>
        </template>
        <template #action>
          <Button :loading="busy" @click="lookup">
            {{ tr('reload') }}
          </Button>
        </template>
      </Alert>
      <Card
        v-for="row in result.channels"
        :key="row.channel_id"
        :title="tr('channelNumber', { id: row.channel_id })"
      >
        <template #extra>
          <Tag
            data-testid="activation-state"
            :color="
              applied(row)
                ? 'green'
                : ['blocked', 'failed'].includes(state(row))
                  ? 'red'
                  : 'default'
            "
          >
            {{ tr(`state.${state(row)}`) }}
          </Tag>
        </template>
        <div class="mb-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <span>{{ tr('targetRevision') }} {{ row.target_revision }}</span>
          <span>{{ tr('desired') }} {{ row.desired ?? '—' }}</span>
          <span>{{ tr('applied') }} {{ row.applied ?? '—' }}</span>
          <Button
            v-if="same(row) && options.edit"
            :disabled="busy"
            size="small"
            data-testid="continue-channel"
            @click="extend(row)"
          >
            {{ tr('continueInstalled') }}
          </Button>
        </div>
        <Alert
          v-if="!applied(row)"
          show-icon
          :type="['blocked', 'failed'].includes(state(row)) ? 'error' : 'info'"
          :message="tr(`stateHelp.${state(row)}`)"
          :description="row.diagnostic ?? undefined"
          class="mb-4"
        >
          <template #action>
            <Popconfirm
              v-if="allowed.has(row.channel_id)"
              :title="
                tr(
                  row.state === 'blocked'
                    ? 'retryConfirmation'
                    : 'activationConfirm',
                  {
                    id: row.channel_id,
                    revision: row.target_revision,
                  },
                )
              "
              @confirm="retry(row)"
            >
              <Button :disabled="busy" danger>
                {{ tr(row.state === 'blocked' ? 'confirmOnly' : 'activate') }}
              </Button>
            </Popconfirm>
          </template>
        </Alert>
        <Verification
          v-if="
            (result.evidence === 'samples' || result.evidence === 'readback') &&
            (row.verification || applied(row))
          "
          :host="session"
          :evidence="result.evidence"
          :key="`${result.change_id}-${row.channel_id}`"
          :channel="row"
          :change-id="result.change_id"
          :current="applied(row)"
        />
      </Card>
    </template>
  </div>
</template>
