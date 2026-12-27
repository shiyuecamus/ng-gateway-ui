<script setup lang="ts">
import type { RestoreRequest } from '#/api/generated/commissioning-create-request';
import type { CommissioningVersionsView } from '#/api/generated/commissioning-versions-view';

import { computed, ref, shallowRef, watch } from 'vue';

import { Alert, Button, Empty, Spin, Tag } from 'ant-design-vue';

import { commissioning } from '#/api/core/commissioning';

import { summary, timestamp, tr } from './workspace';

const props = defineProps<{ channel: number; saving: boolean }>();
const emit = defineEmits<{ restore: [value: RestoreRequest] }>();
const visible = ref(false);
const loading = ref(false);
const error = ref('');
const data = shallowRef<CommissioningVersionsView>();
const position = shallowRef<string[]>([]);
const before = computed(() => position.value.at(-1));
const reload = ref(0);

function first() {
  position.value = [];
  reload.value++;
}
watch([visible, before, reload], async ([show, cursor], _, cleanup) => {
  if (!show) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  const params = cursor ? { before: cursor, head: data.value?.head } : {};
  loading.value = true;
  error.value = '';
  try {
    const page = await commissioning.versions(
      props.channel,
      params,
      controller.signal,
    );
    if (controller.signal.aborted) return;
    if (
      page.channel_id !== props.channel ||
      (params.head && page.head !== params.head)
    )
      throw new Error(tr('stale'));
    data.value = page;
  } catch (error_) {
    if (!controller.signal.aborted) error.value = summary(error_);
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
});
</script>

<template>
  <div class="mt-4 border-t pt-3">
    <Button
      size="small"
      data-testid="show-versions"
      :aria-expanded="visible"
      @click="visible = !visible"
    >
      {{ tr(visible ? 'collapseVersions' : 'versions') }}
    </Button>
    <div v-if="visible" class="mt-3 space-y-3" data-testid="version-table">
      <Alert type="info" show-icon :message="tr('versionHint')" />
      <Alert v-if="error" type="warning" :message="error" />
      <Spin :spinning="loading">
        <header
          v-if="data"
          class="flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {{ tr('desired') }} {{ data.head }} · {{ tr('applied') }}
            {{ data.applied ?? '—' }}
          </span>
          <Button type="link" size="small" @click="first">
            {{ tr('reload') }}
          </Button>
        </header>
        <Empty
          v-if="!data?.versions.length && !loading"
          :description="tr('noVersions')"
        />
        <div v-else-if="data && !error" class="max-h-80 divide-y overflow-auto">
          <section
            v-for="row in data.versions"
            :key="row.revision"
            class="flex flex-wrap items-start justify-between gap-3 py-3"
          >
            <div class="min-w-0">
              <strong>{{
                tr('versionLabel', { version: row.revision })
              }}</strong>
              <Tag class="ml-2">
                {{
                  row.restored_from
                    ? tr('reverted', { revision: row.restored_from })
                    : tr(row.change_id ? 'fromWorkspace' : 'fromMaintenance')
                }}
              </Tag>
              <div class="mt-1 text-xs text-muted-foreground">
                {{ timestamp(row.created_ms) }} ·
                {{ row.bytes.toLocaleString() }} B
              </div>
              <details class="mt-2 max-w-sm text-xs">
                <summary class="cursor-pointer">{{ tr('snapshotId') }}</summary>
                <code v-if="row.change_id">{{ row.change_id }}</code>
                <p class="break-all">SHA-256 · {{ row.content_sha256 }}</p>
              </details>
            </div>
            <Tag v-if="row.revision === data.head" color="blue">
              {{ tr('currentVersion') }}
            </Tag>
            <Button
              v-else
              :disabled="saving || loading"
              :data-testid="`restore-${row.revision}`"
              size="small"
              @click="
                emit('restore', {
                  expected_revision: data.head,
                  from_revision: row.revision,
                  content_sha256: row.content_sha256,
                })
              "
            >
              {{ tr('previewRestore') }}
            </Button>
          </section>
        </div>
        <footer
          v-if="data && (position.length > 0 || data.before) && !error"
          class="flex justify-between gap-2"
        >
          <Button
            size="small"
            :disabled="loading || position.length === 0"
            @click="position = position.slice(0, -1)"
          >
            {{ tr('previous') }}
          </Button>
          <Button
            size="small"
            :disabled="loading || !data.before"
            @click="data.before && (position = [...position, data.before])"
          >
            {{ tr('next') }}
          </Button>
        </footer>
      </Spin>
    </div>
  </div>
</template>
