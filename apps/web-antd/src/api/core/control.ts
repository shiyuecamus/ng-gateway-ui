import type { ControlCancelRequest } from '#/api/generated/control-cancel-request';
import type { ControlCancelView } from '#/api/generated/control-cancel-view';
import type { ControlDetailRequest } from '#/api/generated/control-detail-request';
import type { ControlDetailView } from '#/api/generated/control-detail-view';
import type { ControlHistoryPageRequest } from '#/api/generated/control-history-page-request';
import type { ControlHistoryPageView } from '#/api/generated/control-history-page-view';
import type {
  ControlReconcileRequest,
  JsonValue,
} from '#/api/generated/control-reconcile-request';
import type { ControlReconcileView } from '#/api/generated/control-reconcile-view';
import type { ControlSubmitRequest } from '#/api/generated/control-submit-request';
import type { ControlSubmitView } from '#/api/generated/control-submit-view';

import { requestClient } from '#/api/request';
import { stringifyExact } from '#/shared/scalar';

/** Explicit operator commands keep the original idempotency and target revision. */
export function submitControl(command: ControlSubmitRequest) {
  return requestClient.post<ControlSubmitView>(
    '/control/operations',
    stringifyExact(command),
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: Math.max(20_000, (command.timeout_ms ?? 5000) + 5000),
    },
  );
}

export function cancelControl(
  operationId: string,
  expectedFingerprint: string,
  idempotencyKey: string,
  reason: string,
  signal: AbortSignal,
) {
  const body: ControlCancelRequest = {
    expected_fingerprint: expectedFingerprint,
    idempotency_key: idempotencyKey,
    reason,
  };
  return requestClient.post<ControlCancelView>(
    `/control/operations/${operationId}/cancel`,
    body,
    { signal, timeout: 20_000 },
  );
}

export interface ControlCapabilities {
  canEngineer: boolean;
  canExecuteAction: boolean;
  canReadAll: boolean;
  canReconcile: boolean;
  canWritePoint: boolean;
}

export function listControlOperations(params: ControlHistoryPageRequest) {
  return requestClient.get<ControlHistoryPageView>('/control/operations', {
    params,
  });
}

export function getControlCapabilities() {
  return requestClient.get<ControlCapabilities>('/control/capabilities');
}

export function getControlOperation(
  id: ControlDetailRequest,
  signal?: AbortSignal,
) {
  return requestClient.get<ControlDetailView>(
    `/control/operations/${encodeURIComponent(id)}`,
    { signal },
  );
}

export function reconcileControl(
  id: string,
  expectedFingerprint: string,
  reason: string,
  evidence: JsonValue,
) {
  const body: ControlReconcileRequest = {
    expected_fingerprint: expectedFingerprint,
    reason,
    evidence,
  };
  return requestClient.post<ControlReconcileView>(
    `/control/operations/${encodeURIComponent(id)}/reconcile`,
    body,
  );
}

export function isControlPending(
  state: ControlDetailView['operation']['state'],
) {
  return [
    'awaitingTermination',
    'dispatching',
    'registered',
    'releasePending',
    'selected',
  ].includes(state);
}

export interface ControlServiceStatus {
  activeOperations: number;
  available: boolean;
  fault: null | string;
  maximumActiveOperations: number;
}

export interface ControlAuthority {
  authorityId: string;
  createdAt: string;
  label: string;
  revision: string;
  state: 'unverified' | 'verified';
  updatedAt: string;
}

export interface ControlRoute {
  authorityId: string;
  authorityRevision: null | string;
  channelId: number;
  configurationFingerprint: string;
  deviceId: number;
  revision: string;
  routeSnapshot: unknown;
  state: 'unverified' | 'verified';
  updatedAt: string;
  verificationEvidence: unknown;
  verifiedAt: null | string;
  verifiedBy: null | string;
}

export function getControlServiceStatus() {
  return requestClient.get<ControlServiceStatus>('/control/status');
}

export function getControlRoute(deviceId: number | string) {
  return requestClient.get<ControlRoute | null>(`/control/routes/${deviceId}`);
}

export function getControlAuthority(id: string) {
  return requestClient.get<ControlAuthority>(
    `/control/authorities/${encodeURIComponent(id)}`,
  );
}

export function createControlAuthority(authorityId: string, label: string) {
  return requestClient.post<ControlAuthority>('/control/authorities', {
    authorityId,
    label,
  });
}

export function verifyControlAuthority(
  authority: ControlAuthority,
  reason: string,
  evidence: unknown,
) {
  return requestClient.post<ControlAuthority>(
    `/control/authorities/${encodeURIComponent(authority.authorityId)}/verify`,
    {
      expectedRevision: authority.revision,
      reason,
      evidence,
    },
  );
}

export function proposeControlRoute(
  deviceId: number | string,
  data: {
    authorityId: string;
    channelId: number;
    expectedRevision: null | string;
    reason: string;
    routeSnapshot: unknown;
  },
) {
  return requestClient.put<ControlRoute>(`/control/routes/${deviceId}`, data);
}

export function verifyControlRoute(
  route: ControlRoute,
  reason: string,
  evidence: unknown,
) {
  return requestClient.post<ControlRoute>(
    `/control/routes/${route.deviceId}/verify`,
    {
      expectedRevision: route.revision,
      reason,
      evidence,
    },
  );
}

export function invalidateControlAuthority(
  authority: ControlAuthority,
  reason: string,
  evidence: unknown,
) {
  return requestClient.post<ControlAuthority>(
    `/control/authorities/${encodeURIComponent(authority.authorityId)}/invalidate`,
    {
      expectedRevision: authority.revision,
      reason,
      evidence,
    },
  );
}

export function findControlOperation(idempotencyKey: string) {
  return requestClient.get<ControlDetailView | null>(
    '/control/operations/by-key',
    { params: { idempotency_key: idempotencyKey } },
  );
}
