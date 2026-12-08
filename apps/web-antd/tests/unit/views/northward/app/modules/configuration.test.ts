import { describe, expect, it } from 'vitest';

import { matchesFailedAppRevision } from '#/views/northward/app/modules/configuration';

const policy = {
  capacity: 10,
  dropPolicy: 0 as const,
  blockDuration: 0,
  bufferEnabled: false,
  bufferCapacity: 10,
  bufferExpireMs: 0,
  latestCapacity: 16,
  latestMaxBytes: 131_072,
  deliveryMaxInFlight: 2,
  deliveryMaxPayloadBytes: 16_384,
  deliveryTimeoutMs: 5000,
  deliveryRetryMs: 100,
  replyCapacity: 16,
  replyMaxBytes: 131_072,
  replyMaxInFlight: 2,
};
const draft = {
  id: 7,
  name: 'owned-app',
  expectedRevision: '9007199254740992',
  description: '',
  config: {
    communication: { tls: true, retain: false, timeout: 0, ca: null },
    unused: undefined,
  },
  retryPolicy: {
    maxAttempts: 0,
    initialIntervalMs: 100,
    maxIntervalMs: 1000,
    randomizationFactor: 0,
    multiplier: 2,
    maxElapsedTimeMs: null,
  },
  queuePolicy: policy,
};
const current = () => ({
  id: draft.id,
  name: draft.name,
  description: draft.description,
  config: { communication: { ca: null, timeout: 0, retain: false, tls: true } },
  desired_revision: '9007199254740993',
  applied_revision: '9007199254740991',
  configuration_state: 'failed' as const,
  retry_policy: {
    max_attempts: 0,
    initial_interval_ms: '100',
    max_interval_ms: '1000',
    randomization_factor: 0,
    multiplier: 2,
    max_elapsed_time_ms: null,
  },
  queue_policy: {
    capacity: 10,
    drop_policy: 0,
    block_duration: '0',
    buffer_enabled: false,
    buffer_capacity: 10,
    buffer_expire_ms: '0',
    latest_capacity: 16,
    latest_max_bytes: '131072',
    delivery_max_in_flight: 2,
    delivery_max_payload_bytes: '16384',
    delivery_timeout_ms: '5000',
    delivery_retry_ms: '100',
    reply_capacity: 16,
    reply_max_bytes: '131072',
    reply_max_in_flight: 2,
  },
});

describe('persisted application revision recovery', () => {
  it('recognizes omitted unlimited retry budgets as the native null defaults without conflating zero retries', () => {
    const native = {
      ...current(),
      retry_policy: {
        ...current().retry_policy,
        max_attempts: null,
        max_elapsed_time_ms: null,
      },
    };
    expect(
      matchesFailedAppRevision(
        {
          ...draft,
          retryPolicy: {
            ...draft.retryPolicy,
            maxAttempts: undefined,
            maxElapsedTimeMs: undefined,
          },
        },
        native,
      ),
    ).toBe(true);
    expect(matchesFailedAppRevision(draft, native)).toBe(false);
  });

  it('recognizes the exact failed wire target with precise revisions and omitted undefined values', () => {
    expect(matchesFailedAppRevision(draft, current())).toBe(true);
  });

  it('refuses newer writers, different content, different app and non-failed states', () => {
    expect(
      matchesFailedAppRevision(draft, {
        ...current(),
        desired_revision: '9007199254740994',
      }),
    ).toBe(false);
    expect(
      matchesFailedAppRevision(draft, {
        ...current(),
        config: { communication: { tls: false } },
      }),
    ).toBe(false);
    expect(matchesFailedAppRevision(draft, { ...current(), id: 8 })).toBe(
      false,
    );
    expect(
      matchesFailedAppRevision(draft, {
        ...current(),
        configuration_state: 'active',
      }),
    ).toBe(false);
    expect(
      matchesFailedAppRevision(draft, {
        ...current(),
        queue_policy: { ...current().queue_policy, latest_max_bytes: '262144' },
      }),
    ).toBe(false);
  });

  it('preserves explicit values and refuses invalid or already-applied revisions', () => {
    expect(
      matchesFailedAppRevision(draft, { ...current(), description: null }),
    ).toBe(false);
    expect(
      matchesFailedAppRevision(
        { ...draft, expectedRevision: '1e3' },
        current(),
      ),
    ).toBe(false);
    expect(
      matchesFailedAppRevision(draft, {
        ...current(),
        applied_revision: current().desired_revision,
      }),
    ).toBe(false);
  });
});
