import type { AppInfo } from '@vben/types';

import type { AppPageRecord } from '#/api/generated/app-page-view';

import { isEqual } from '@vben-core/shared/utils';

/** A failed HTTP write can still have persisted the exact submitted revision. */
export type AppFormResult =
  | { configuration: AppPageRecord; kind: 'persisted-failed' }
  | { kind: 'applied' }
  | { kind: 'unconfirmed' };

type AppDraft = Partial<Pick<AppInfo, 'queuePolicy'>> &
  Pick<
    AppInfo,
    | 'config'
    | 'description'
    | 'expectedRevision'
    | 'id'
    | 'name'
    | 'retryPolicy'
  >;
type AppRevision = Pick<
  AppPageRecord,
  | 'applied_revision'
  | 'config'
  | 'configuration_state'
  | 'description'
  | 'desired_revision'
  | 'id'
  | 'name'
  | 'queue_policy'
  | 'retry_policy'
>;

/** Match the failed next target by wire content; this does not identify its author. */
export function matchesFailedAppRevision(
  draft: AppDraft,
  current: AppRevision,
): boolean {
  const revision = draft.expectedRevision;
  if (
    draft.id !== current.id ||
    current.configuration_state !== 'failed' ||
    !revision ||
    !/^[1-9]\d{0,18}$/.test(revision) ||
    !/^[1-9]\d{0,18}$/.test(current.desired_revision) ||
    BigInt(current.desired_revision) !== BigInt(revision) + 1n ||
    current.applied_revision === current.desired_revision
  )
    return false;

  const retry = draft.retryPolicy;
  const queue = draft.queuePolicy;
  // Compare the submitted values to their canonical read representation.
  const encoded = JSON.stringify({
    name: draft.name,
    config: draft.config,
    retry_policy: {
      initial_interval_ms: String(retry.initialIntervalMs),
      max_interval_ms: String(retry.maxIntervalMs),
      max_attempts: retry.maxAttempts ?? null,
      max_elapsed_time_ms:
        typeof retry.maxElapsedTimeMs === 'number'
          ? String(retry.maxElapsedTimeMs)
          : null,
      randomization_factor: retry.randomizationFactor,
      multiplier: retry.multiplier,
    },
    ...(queue === undefined
      ? {}
      : {
          queue_policy: {
            capacity: queue.capacity,
            drop_policy: queue.dropPolicy,
            block_duration: String(queue.blockDuration),
            buffer_enabled: queue.bufferEnabled,
            buffer_capacity: queue.bufferCapacity,
            buffer_expire_ms: String(queue.bufferExpireMs),
            latest_capacity: queue.latestCapacity,
            latest_max_bytes: String(queue.latestMaxBytes),
            delivery_max_in_flight: queue.deliveryMaxInFlight,
            delivery_max_payload_bytes: String(queue.deliveryMaxPayloadBytes),
            delivery_timeout_ms: String(queue.deliveryTimeoutMs),
            delivery_retry_ms: String(queue.deliveryRetryMs),
            reply_capacity: queue.replyCapacity,
            reply_max_bytes: String(queue.replyMaxBytes),
            reply_max_in_flight: queue.replyMaxInFlight,
          },
        }),
    ...(draft.description === undefined
      ? {}
      : { description: draft.description }),
  });
  const wire: Record<string, unknown> = JSON.parse(encoded);
  return Object.entries(wire).every(([key, value]) =>
    isEqual(current[key as keyof AppRevision], value),
  );
}
