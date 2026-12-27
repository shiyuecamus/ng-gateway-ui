import type { IdType } from '@vben/types';

import { requestClient } from '#/api/request';

export interface CapabilityDefinition {
  id: string;
  permissionScope: string;
  resourcePermission: null | { operation: string; resource: string };
  platforms: number[];
  requestSchema: Record<string, unknown>;
  responseSchema: Record<string, unknown>;
  maxRequestBytes: number;
  maxResponseBytes: number;
  timeoutMs: number;
  requiresReady: boolean;
}
export interface CapabilityInventory {
  configurationRevision: string;
  definitions: CapabilityDefinition[];
}
export type MmsName =
  | { domain: string; item: string; kind: 'domain' }
  | { item: string; kind: 'association' | 'vmd' };
export interface MmsAlternateAccess {
  entries: {
    component_name: null | string;
    nested: MmsAlternateAccess | null;
    selection:
      | { count: number; kind: 'indexRange'; low_index: number }
      | { index: number; kind: 'index' }
      | { kind: 'allElements' }
      | { kind: 'component'; name: string };
  }[];
}
export function getChannelCapabilities(channelId: IdType, signal: AbortSignal) {
  return requestClient.get<CapabilityInventory>(
    `/channel/${channelId}/capabilities`,
    { signal, responseReturn: 'body' },
  );
}
