<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import { useNow } from '@vueuse/core';
import { Alert, Button, Card, Checkbox, Empty, Tag } from 'ant-design-vue';

import Comparison from './comparison.vue';
import PublicationSpace from './publication-space.vue';
import { timestamp, tr, useSession } from './workspace';

const { review, draft, busy, active, options, intent, preview, publish, go } =
  useSession();
const agreed = ref(false);
const now = useNow({ interval: 1000 });
const expired = computed(
  () =>
    !!review.value && now.value.getTime() >= Number(review.value.expires_ms),
);
const unavailable = computed(
  () => busy.value || active.value || !options.publish,
);
const confirmable = computed(
  () =>
    review.value?.can_publish &&
    review.value.storage.fits &&
    !unavailable.value &&
    !expired.value &&
    !intent.value &&
    (review.value.reconnect_channels.length === 0 || agreed.value),
);
const indicators = computed(() => {
  const row = review.value;
  if (!row) return [];
  return [
    { field: 'newChannels', count: Number(!draft.value.channel_id) },
    { field: 'newDevices', count: row.new_devices },
    { field: 'newPoints', count: row.new_points },
    { field: 'newActions', count: row.new_actions },
    { field: 'changes', count: row.changed },
    { field: 'retainedPoints', count: row.retained },
    { field: 'deletions', count: row.removed },
    { field: 'issues', count: row.conflict_count },
  ];
});
watch(review, () => {
  agreed.value = false;
});
</script>

<template>
  <Card v-if="!review">
    <Empty :description="tr(active ? 'stopFirst' : 'reviewNeeded')">
      <Button
        data-testid="refresh-review"
        type="primary"
        :disabled="unavailable"
        @click="preview"
      >
        {{ tr('review') }}
      </Button>
    </Empty>
  </Card>
  <div v-else class="space-y-4" data-testid="review">
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      <div
        v-for="badge in indicators"
        :key="badge.field"
        class="rounded-lg border bg-card px-4 py-3"
      >
        <div class="text-sm text-muted-foreground">
          {{ tr(`totals.${badge.field}`) }}
        </div>
        <strong
          :data-testid="`count-${badge.field}`"
          class="mt-1 block text-xl tabular-nums"
          :class="{
            'text-destructive':
              badge.count && ['issues', 'deletions'].includes(badge.field),
          }"
        >
          {{ badge.count.toLocaleString() }}
        </strong>
      </div>
    </div>
    <div
      class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,27%)]"
    >
      <Card :title="tr('diffTitle')">
        <template #extra>
          <Tag>{{ tr('revision', { rev: review.draft_rev }) }}</Tag>
        </template>
        <Alert
          v-if="
            review.conflict_count > 0 ||
            (!review.can_publish && review.storage.fits)
          "
          show-icon
          :type="review.conflict_count ? 'error' : 'info'"
          :message="tr(review.conflict_count ? 'resolveConflicts' : 'noChange')"
          class="mb-3"
        />
        <Alert
          v-if="review.unobserved"
          show-icon
          type="info"
          class="mb-3"
          :message="tr('unobserved', { count: review.unobserved })"
          :description="tr('trustedNote')"
        />
        <Alert
          v-if="review.control_targets"
          show-icon
          type="warning"
          class="mb-3"
          :message="tr('effectCount', { count: review.control_targets })"
          :description="tr('noExecution')"
        />
        <Alert
          v-if="review.retired_grants || review.stale_feedback"
          type="warning"
          show-icon
          class="mb-3"
          :message="
            tr('bindingImpacts', {
              grants: review.retired_grants,
              feedback: review.stale_feedback,
            })
          "
          :description="tr('reviewBindings')"
        />
        <Alert
          v-if="review.edited_devices || review.removed_devices"
          class="mb-3"
          show-icon
          type="warning"
          :message="
            tr('restoreDevices', {
              updated: review.edited_devices,
              removed: review.removed_devices,
            })
          "
        />
        <Alert
          v-if="review.removed"
          show-icon
          type="warning"
          class="mb-3"
          :message="tr('removeCount', { count: review.removed })"
        />
        <Alert
          v-if="review.base_revision !== review.desired"
          type="warning"
          show-icon
          :message="
            tr('advancedVersion', {
              base: review.base_revision ?? '—',
              current: review.desired ?? '—',
            })
          "
        />
        <Comparison :key="review.preview_id" :review="review" />
        <Button v-if="!review.restored_from" @click="go('selection')">
          {{ tr('returnSelection') }}
        </Button>
      </Card>
      <Card :title="tr('impact')">
        <div class="space-y-3">
          <h3 class="font-medium">
            {{ tr(`activation.${review.activation}`) }}
          </h3>
          <p class="text-sm text-muted-foreground">
            {{ tr(`impactHint.${review.activation}`) }}
          </p>
          <p v-if="review.desired" data-testid="before-activation">
            {{ tr('beforeActivation') }} · {{ tr('desired') }}
            {{ review.desired }} · {{ tr('applied') }}
            {{ review.applied ?? '—' }}
          </p>
          <p v-else data-testid="first-configuration">
            {{ tr('firstConfiguration') }}
          </p>
          <Tag v-if="review.channel_changed">{{ tr('connectionChanged') }}</Tag>
          <p v-if="review.engineering_changed">
            {{
              tr('engineeringChanged', {
                reports: review.report_activation,
                goose: review.goose_subscriptions,
              })
            }}
          </p>
          <div>
            <h3 class="mb-2 font-medium">{{ tr('affected') }}</h3>
            <span
              v-if="review.applications.length === 0"
              class="text-sm text-muted-foreground"
            >
              {{ tr('noDestinations') }}
            </span>
            <div
              v-if="review.applications.length > 0"
              class="max-h-56 space-y-2 overflow-y-auto"
              data-testid="review-apps"
            >
              <div
                v-for="app in review.applications"
                :key="app.id"
                class="rounded border p-2"
              >
                <strong class="break-all">
                  {{ app.name }}
                </strong>
                <span class="text-xs text-muted-foreground">
                  #{{ app.id }} · {{ app.plugin }}
                </span>
                <p class="mt-1 text-xs">
                  {{ tr('desired') }} {{ app.revision }} · {{ tr('applied') }}
                  {{ app.applied ?? '—' }}
                </p>
                <div class="mt-2 flex flex-wrap gap-1">
                  <Tag>
                    {{ tr(app.all_devices ? 'allDevices' : 'selectedDevices') }}
                  </Tag>
                  <Tag v-if="!app.enabled">{{ tr('state.disabled') }}</Tag>
                  <Tag v-else-if="app.revision !== app.applied" color="warning">
                    {{ tr('awaitingActivation') }}
                  </Tag>
                </div>
              </div>
            </div>
          </div>
          <PublicationSpace :projection="review.storage" />
          <p
            v-if="review.reconnect_channels.length > 0"
            class="break-all text-sm"
          >
            <Checkbox v-model:checked="agreed" data-testid="agree-reconnect">
              {{
                tr('reconnectConsent', {
                  ids: review.reconnect_channels.join(', '),
                })
              }}
            </Checkbox>
          </p>
          <details class="text-xs text-muted-foreground">
            <summary class="cursor-pointer">{{ tr('reviewIdentity') }}</summary>
            <p class="my-2 break-all">{{ review.preview_id }}</p>
            <code class="break-all">{{ review.preview_digest }}</code>
          </details>
          <Alert
            v-if="expired"
            show-icon
            type="warning"
            :message="tr('reviewExpired')"
          />
          <p v-else class="text-xs text-muted-foreground">
            {{ tr('validUntil', { time: timestamp(review.expires_ms) }) }}
          </p>
          <div class="flex flex-wrap gap-3 border-t pt-4">
            <Button
              :disabled="unavailable || !!intent"
              data-testid="refresh-review"
              @click="preview"
            >
              {{ tr('refreshPreview') }}
            </Button>
            <Button
              :disabled="!confirmable"
              type="primary"
              data-testid="publish-change"
              :danger="!!review.removed || review.reconnect_channels.length > 0"
              @click="publish"
            >
              {{
                tr(
                  review.activation === 'disabled'
                    ? 'publishDisabled'
                    : 'publish',
                )
              }}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  </div>
</template>
