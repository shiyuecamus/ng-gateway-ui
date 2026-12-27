import type { InjectionKey } from 'vue';

import type { IdType, ImportPreview } from '@vben/types';

import type { ChannelDetailView } from '#/api/generated/channel-detail-view';
import type { CommissioningChangeView } from '#/api/generated/commissioning-change-view';
import type { CommissioningEditRequest } from '#/api/generated/commissioning-edit-request';
import type { CommissioningEditView } from '#/api/generated/commissioning-edit-view';

import { inject, onBeforeUnmount, ref, shallowRef } from 'vue';

import { useFileDialog } from '@vueuse/core';
import { message } from 'ant-design-vue';

import { getChannelById } from '#/api/core/channel';
import { useImportFlow } from '#/shared/composables/use-import-flow';

import {
  positiveRevision,
  summary,
  tr,
} from '../../../commissioning/workspace';

export type Head = Readonly<{ channel: number; revision: string }>;
export type ChangeRequest = {
  fields?: ReadonlyArray<
    Readonly<{ after: string; before: string; name: string }>
  >;
  original: 'new' | readonly [Head, ...Head[]];
  prepare: (query: CommissioningEditRequest) => Promise<CommissioningEditView>;
  title: string;
};
type Workbook = {
  preview: (file: File) => Promise<ImportPreview>;
  refresh: () => Promise<void>;
  review: (
    query: CommissioningEditRequest,
    file: File,
  ) => Promise<CommissioningEditView>;
  title: string;
};
type Stage = (
  change: ChangeRequest,
) => Promise<CommissioningChangeView | undefined>;

export const edits: InjectionKey<Stage> = Symbol('channel proposals');

export function readHead(
  row: Pick<ChannelDetailView, 'configuration' | 'id'>,
): Head {
  const revision = row.configuration?.desired_revision;
  if (
    !revision ||
    !Number.isSafeInteger(row.id) ||
    row.id < 1 ||
    !positiveRevision.safeParse(revision).success
  )
    throw new Error(tr('stale'));
  return Object.freeze({ channel: row.id, revision });
}

/** Read the channel first. Later data can only make this precondition more conservative. */
export function useGridEdits() {
  const stage = inject(edits);
  if (!stage) throw new Error(tr('noEditOwner'));
  const current = shallowRef<Head>();
  const editing = shallowRef<Head>();
  let read = 0;
  const picking = useFileDialog({ accept: '.xlsx', multiple: false });
  const importing = ref(false);
  let lifetime = 0;
  let activeReview: AbortController | undefined;
  let selection:
    | undefined
    | { original: Head; token: number; workbook: Workbook };
  function clear() {
    read++;
    lifetime++;
    activeReview?.abort();
    activeReview = undefined;
    current.value = undefined;
    editing.value = undefined;
    selection = undefined;
    importing.value = false;
    picking.reset();
  }
  onBeforeUnmount(clear);
  function workbook(request: Workbook) {
    const original = current.value;
    if (!original) {
      message.warning(tr('draftLost'));
      return;
    }
    if (importing.value) return;
    // Freeze ownership before the OS dialog opens. Grid refreshes and workbook
    // validation never replace the revision that was visible at selection.
    selection = { original, workbook: request, token: lifetime };
    picking.open();
  }
  picking.onCancel(() => {
    selection = undefined;
  });
  picking.onChange(async (files) => {
    const file = files?.[0];
    const chosen = selection;
    if (!file || !chosen || chosen.token !== lifetime || importing.value)
      return;
    selection = undefined;
    importing.value = true;
    const { original, workbook: source, token } = chosen;
    const owner = new AbortController();
    activeReview = owner;
    let reviewed = false;
    try {
      const { runImport } = useImportFlow({
        previewRequest: source.preview,
        reviewRequest: (f) => {
          reviewed = true;
          if (lifetime !== token) throw new Error(tr('draftLost'));
          return stage({
            original: [original],
            title: tr('confirmImport', { name: f.name }),
            prepare: (query) => source.review(query, f),
          });
        },
      });
      await runImport(file, {
        title: source.title,
        signal: owner.signal,
        onDone: () => (lifetime === token ? source.refresh() : undefined),
      });
    } catch (error) {
      if (lifetime === token && !reviewed) message.error(summary(error));
    } finally {
      if (lifetime === token) {
        activeReview = undefined;
        importing.value = false;
        picking.reset();
      }
    }
  });
  async function snapshot<T>(channel: IdType, load: () => Promise<T>) {
    const sequence = ++read;
    current.value = undefined;
    const channelRow = await getChannelById(channel);
    if (sequence !== read || channelRow.id !== Number(channel))
      throw new Error(tr('stale'));
    const head = readHead(channelRow);
    const rows = await load();
    if (sequence !== read) throw new Error(tr('stale'));
    current.value = head;
    return rows;
  }
  function begin() {
    editing.value = current.value;
    return !!editing.value;
  }
  return {
    stage,
    current,
    editing,
    snapshot,
    begin,
    clear,
    workbook,
    importing,
  };
}
