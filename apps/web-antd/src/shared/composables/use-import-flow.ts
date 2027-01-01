import type { ImportPreview } from '@vben/types';

import type { CommissioningChangeView } from '#/api/generated/commissioning-change-view';

import { h, ref } from 'vue';

import {
  Descriptions,
  List,
  message,
  Modal,
  Tag,
  Typography,
} from 'ant-design-vue';

import { $t } from '#/locales';

type ImportFlowOptions = {
  /** Callback executed after a confirmed installation */
  onDone?: () => Promise<void> | void;
  /** A closed or replaced grid cannot submit this review. */
  signal?: AbortSignal;
  /** Title displayed in the preview modal */
  title: string;
};

type UseImportFlowParams = {
  /** Request function that returns a preview summary */
  previewRequest: (file: File) => Promise<ImportPreview>;
  /** Review the complete import and return only an acknowledged receipt */
  reviewRequest: (file: File) => Promise<CommissioningChangeView | undefined>;
};

/**
 * Validate every row before presenting a version-bound installation review.
 * It renders a confirmation modal with a preview summary and errors.
 */
export function useImportFlow({
  previewRequest,
  reviewRequest,
}: UseImportFlowParams) {
  const loading = ref(false);

  function renderPreviewContent(preview: ImportPreview) {
    const statsNode = h(
      Descriptions,
      { column: 2, size: 'middle', bordered: true },
      {
        default: () => [
          h(
            Descriptions.Item,
            { label: $t('import.preview.total') },
            {
              default: () =>
                h(Tag, { color: 'blue' }, () => `${preview.totalRows}`),
            },
          ),
          h(
            Descriptions.Item,
            { label: $t('import.preview.valid') },
            {
              default: () =>
                h(Tag, { color: 'blue' }, () => `${preview.valid}`),
            },
          ),
          h(
            Descriptions.Item,
            { label: $t('import.preview.invalid') },
            {
              default: () =>
                h(Tag, { color: 'red' }, () => `${preview.invalid}`),
            },
          ),
          h(
            Descriptions.Item,
            { label: $t('import.preview.warn') },
            {
              default: () => h(Tag, { color: 'gold' }, () => `${preview.warn}`),
            },
          ),
        ],
      },
    );

    const errorsNode =
      preview.errors && preview.errors.length > 0
        ? h(
            List,
            {
              bordered: true,
              size: 'small',
              dataSource: preview.errors,
              style: 'margin-top:8px; max-height:240px; overflow:auto;',
            },
            {
              renderItem: ({ item }: { item: any }) =>
                h(
                  List.Item,
                  {},
                  {
                    default: () =>
                      h(
                        Typography.Text,
                        { type: 'danger' },
                        {
                          default: () =>
                            `${$t('import.preview.errorRow')}: ${item.row}，${$t('import.preview.errorField')}: ${item.field}，${$t('import.preview.errorMessage')}: ${item.message}`,
                        },
                      ),
                  },
                ),
            },
          )
        : null;

    return h('div', {}, [
      h('p', { class: 'mb-3' }, $t('import.preview.scope')),
      statsNode,
      errorsNode,
    ]);
  }

  async function runImport(file: File, opts: ImportFlowOptions) {
    loading.value = true;
    try {
      if (opts.signal?.aborted) return;
      const preview = await previewRequest(file);
      if (opts.signal?.aborted) return;
      const canReview =
        preview.valid > 0 &&
        preview.invalid === 0 &&
        preview.valid === preview.totalRows;

      return await new Promise<void>((resolve, reject) => {
        const retire = () => {
          modal.destroy();
          resolve();
        };
        const modal = Modal.confirm({
          title: opts.title,
          width: '70%',
          type: 'info',
          content: renderPreviewContent(preview),
          okText: $t('page.commissioning.continueReview'),
          cancelText: $t('import.actions.cancel'),
          okButtonProps: { disabled: !canReview },
          async onOk() {
            try {
              opts.signal?.removeEventListener('abort', retire);
              if (!canReview || opts.signal?.aborted) {
                resolve();
                return;
              }
              const receipt = await reviewRequest(file);
              if (receipt) {
                await opts.onDone?.();
              }
              resolve();
            } catch (error: any) {
              message.error(
                error?.response?.data?.message ||
                  error?.message ||
                  $t('import.message.reviewFailed'),
              );
              reject(error);
            } finally {
              modal.destroy();
            }
          },
          onCancel() {
            opts.signal?.removeEventListener('abort', retire);
            resolve();
          },
        });
        opts.signal?.addEventListener('abort', retire, { once: true });
      });
    } finally {
      loading.value = false;
    }
  }

  return { loading, runImport };
}
