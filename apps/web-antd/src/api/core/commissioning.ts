import type { CommissioningAccessRequest } from '#/api/generated/commissioning-access-request';
import type { CommissioningAccessView } from '#/api/generated/commissioning-access-view';
import type { CommissioningChangeRequest } from '#/api/generated/commissioning-change-request';
import type { CommissioningChangeView } from '#/api/generated/commissioning-change-view';
import type { CommissioningComparisonRequest } from '#/api/generated/commissioning-comparison-request';
import type { CommissioningComparisonView } from '#/api/generated/commissioning-comparison-view';
import type { CommissioningCreateRequest } from '#/api/generated/commissioning-create-request';
import type { CommissioningCreateView } from '#/api/generated/commissioning-create-view';
import type { CommissioningDraftRequest } from '#/api/generated/commissioning-draft-request';
import type { CommissioningDraftView } from '#/api/generated/commissioning-draft-view';
import type { CommissioningEntriesRequest } from '#/api/generated/commissioning-entries-request';
import type { CommissioningEntriesView } from '#/api/generated/commissioning-entries-view';
import type { CommissioningGrantRequest } from '#/api/generated/commissioning-grant-request';
import type { CommissioningGrantView } from '#/api/generated/commissioning-grant-view';
import type { CommissioningInspectRequest } from '#/api/generated/commissioning-inspect-request';
import type { CommissioningInspectView } from '#/api/generated/commissioning-inspect-view';
import type { CommissioningInventoryRequest } from '#/api/generated/commissioning-inventory-request';
import type { CommissioningInventoryView } from '#/api/generated/commissioning-inventory-view';
import type { CommissioningListRequest } from '#/api/generated/commissioning-list-request';
import type { CommissioningListView } from '#/api/generated/commissioning-list-view';
import type { CommissioningOperationRequest } from '#/api/generated/commissioning-operation-request';
import type { CommissioningOperationView } from '#/api/generated/commissioning-operation-view';
import type { CommissioningOptionsView } from '#/api/generated/commissioning-options-view';
import type { CommissioningRecheckRequest } from '#/api/generated/commissioning-recheck-request';
import type { CommissioningRecheckView } from '#/api/generated/commissioning-recheck-view';
import type { CommissioningReviewRequest } from '#/api/generated/commissioning-review-request';
import type { CommissioningReviewView } from '#/api/generated/commissioning-review-view';
import type { CommissioningSelectRequest } from '#/api/generated/commissioning-select-request';
import type { CommissioningSelectView } from '#/api/generated/commissioning-select-view';
import type { CommissioningSourceRequest } from '#/api/generated/commissioning-source-request';
import type { CommissioningSourceView } from '#/api/generated/commissioning-source-view';
import type { CommissioningStartRequest } from '#/api/generated/commissioning-start-request';
import type { CommissioningStartView } from '#/api/generated/commissioning-start-view';
import type { CommissioningUpdateRequest } from '#/api/generated/commissioning-update-request';
import type { CommissioningUpdateView } from '#/api/generated/commissioning-update-view';
import type { CommissioningVerificationRequest } from '#/api/generated/commissioning-verification-request';
import type { CommissioningVerificationView } from '#/api/generated/commissioning-verification-view';
import type { CommissioningVersionsRequest } from '#/api/generated/commissioning-versions-request';
import type { CommissioningVersionsView } from '#/api/generated/commissioning-versions-view';
import type { CommissioningWorkbookRequest } from '#/api/generated/commissioning-workbook-request';
import type { CommissioningWorkbookView } from '#/api/generated/commissioning-workbook-view';

import { requestClient } from '#/api/request';

const root = '/commissioning';
const draft = (id: string) => `${root}/drafts/${encodeURIComponent(id)}`;
const task = (id: string) => `${root}/tasks/${encodeURIComponent(id)}`;
const change = (id: string) => `${root}/changes/${encodeURIComponent(id)}`;
const run = (id: string) =>
  `${root}/verification-runs/${encodeURIComponent(id)}`;

/** Browser requests carry only UI intent. The host owns runtime identity, drivers and network policy. */
export const commissioning = {
  options(signal?: AbortSignal) {
    return requestClient.get<CommissioningOptionsView>(`${root}/options`, {
      signal,
    });
  },
  drafts(params: CommissioningListRequest, signal?: AbortSignal) {
    return requestClient.get<CommissioningListView>(`${root}/drafts`, {
      params,
      signal,
    });
  },
  create(body: CommissioningCreateRequest) {
    return requestClient.post<CommissioningCreateView>(`${root}/drafts`, body);
  },
  detail(id: CommissioningDraftRequest, signal?: AbortSignal) {
    return requestClient.get<CommissioningDraftView>(draft(id), { signal });
  },
  update(id: string, data: CommissioningUpdateRequest) {
    return requestClient.request<CommissioningUpdateView>(draft(id), {
      method: 'PATCH',
      data,
    });
  },
  discard(draftId: string, previewId: string, request_id: string) {
    return requestClient.delete<boolean>(
      `${root}/edits/${encodeURIComponent(draftId)}/previews/${encodeURIComponent(previewId)}`,
      { params: { request_id } },
    );
  },
  close(id: string, expected_draft_rev: string) {
    return requestClient.delete(draft(id), { params: { expected_draft_rev } });
  },
  workbook(
    id: string,
    params: CommissioningWorkbookRequest,
    file: File,
    signal: AbortSignal,
  ) {
    return requestClient.upload<CommissioningWorkbookView>(
      `${draft(id)}/workbook`,
      { file },
      { params, signal, timeout: 120_000 },
    );
  },
  template(id: string, signal: AbortSignal) {
    return requestClient.download<Blob>(`${draft(id)}/workbook`, {
      signal,
      timeout: 60_000,
    });
  },
  source(id: string, body: CommissioningSourceRequest, signal?: AbortSignal) {
    return requestClient.post<CommissioningSourceView>(
      `${draft(id)}/sources`,
      body,
      { timeout: 120_000, signal },
    );
  },
  versions(
    channel: number,
    params: CommissioningVersionsRequest,
    signal: AbortSignal,
  ) {
    return requestClient.get<CommissioningVersionsView>(
      `${root}/channels/${channel}/versions`,
      { params, signal },
    );
  },
  inventory(
    id: string,
    body: CommissioningInventoryRequest,
    signal: AbortSignal,
  ) {
    return requestClient.post<CommissioningInventoryView>(
      `${draft(id)}/inventory`,
      body,
      { signal, timeout: 60_000 },
    );
  },
  entries(
    id: string,
    params: CommissioningEntriesRequest,
    signal?: AbortSignal,
  ) {
    return requestClient.get<CommissioningEntriesView>(`${draft(id)}/entries`, {
      params,
      signal,
    });
  },
  select(id: string, body: CommissioningSelectRequest) {
    return requestClient.post<CommissioningSelectView>(
      `${draft(id)}/selections`,
      body,
      { timeout: 60_000 },
    );
  },
  start(id: string, body: CommissioningStartRequest) {
    return requestClient.post<CommissioningStartView>(
      `${draft(id)}/tasks`,
      body,
    );
  },
  task(id: string, signal?: AbortSignal) {
    return requestClient.get<CommissioningOperationView>(task(id), { signal });
  },
  command(id: string, body: Exclude<CommissioningOperationRequest, unknown[]>) {
    return requestClient.post<CommissioningOperationView>(
      `${task(id)}/commands`,
      body,
    );
  },
  stop(id: string) {
    return requestClient.post<CommissioningOperationView>(`${task(id)}/stop`);
  },
  comparison(
    id: string,
    params: CommissioningComparisonRequest,
    signal: AbortSignal,
  ) {
    return requestClient.get<CommissioningComparisonView>(
      `${draft(id)}/comparison`,
      { params, signal },
    );
  },
  review(id: string, body: CommissioningReviewRequest) {
    return requestClient.post<CommissioningReviewView>(
      `${draft(id)}/preview`,
      body,
      { timeout: 60_000 },
    );
  },
  submit(body: CommissioningChangeRequest) {
    return requestClient.post<CommissioningChangeView>(
      `${root}/changes`,
      body,
      { timeout: 120_000 },
    );
  },
  result(id: string, signal?: AbortSignal) {
    return requestClient.get<CommissioningChangeView>(change(id), { signal });
  },
  access(params: CommissioningAccessRequest, signal?: AbortSignal) {
    return requestClient.get<CommissioningAccessView>(
      `${root}/control-access`,
      { params, signal },
    );
  },
  grant(body: CommissioningGrantRequest) {
    return requestClient.put<CommissioningGrantView>(
      `${root}/control-access`,
      body,
    );
  },
  verification(
    id: string,
    params: CommissioningVerificationRequest,
    signal?: AbortSignal,
  ) {
    return requestClient.get<CommissioningVerificationView>(run(id), {
      params,
      signal,
    });
  },
  recheck(id: string, body: CommissioningRecheckRequest) {
    return requestClient.post<CommissioningRecheckView>(
      `${change(id)}/verification-runs`,
      body,
    );
  },
  inspect(id: string, body: CommissioningInspectRequest) {
    return requestClient.post<CommissioningInspectView>(
      `${run(id)}/readbacks`,
      body,
      { timeout: 60_000 },
    );
  },
};
