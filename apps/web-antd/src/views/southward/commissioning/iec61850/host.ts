import type { InjectionKey, Ref } from 'vue';

import type {
  PublicationPreview,
  PublicationRequest,
} from '#/api/core/engineering';
import type { CommissioningDraftView } from '#/api/generated/commissioning-draft-view';

import { inject } from 'vue';

/** The specialized worksheet can stage selections. Only the parent reviews a production change. */
interface Editor {
  draft: Readonly<Ref<CommissioningDraftView>>;
  canEdit: Readonly<Ref<boolean>>;
  busy: Readonly<Ref<boolean>>;
  attach: (digest: string, label: string) => Promise<void>;
  stage: (
    digest: string,
    request: PublicationRequest,
    signal: AbortSignal,
  ) => Promise<PublicationPreview>;
  review: () => Promise<void>;
}
export const editor: InjectionKey<Editor> = Symbol('IEC 61850 worksheet');
export function useEditor() {
  const state = inject(editor);
  if (!state)
    throw new Error('IEC 61850 worksheet requires a commissioning draft');
  return state;
}
