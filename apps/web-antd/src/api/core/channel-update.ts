import type {
  ChannelInfo,
  ConnectionPolicy,
  IdType,
  RetryPolicy,
} from '@vben/types';

import type { ChannelCreateRequest } from '../generated/channel-create-request';
import type { ChannelDetailView } from '../generated/channel-detail-view';
import type { ChannelUpdateRequest } from '../generated/channel-update-request';

type ChannelEdit = Pick<
  ChannelInfo,
  | 'collectionType'
  | 'driverConfig'
  | 'driverId'
  | 'name'
  | 'period'
  | 'reportType'
> & {
  connectionPolicy: Partial<Omit<ConnectionPolicy, 'backoff'>> & {
    backoff?: Partial<RetryPolicy>;
  };
};

function decimalMilliseconds(value?: number): string | undefined {
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError('Invalid channel policy duration');
  }
  return String(value);
}

export function channelConnectionRequest(
  policy: ChannelEdit['connectionPolicy'],
) {
  const { backoff, connectTimeoutMs, readTimeoutMs, writeTimeoutMs } = policy;
  return {
    connect_timeout_ms: decimalMilliseconds(connectTimeoutMs),
    read_timeout_ms: decimalMilliseconds(readTimeoutMs),
    write_timeout_ms: decimalMilliseconds(writeTimeoutMs),
    backoff: backoff && {
      max_attempts: backoff.maxAttempts,
      initial_interval_ms: decimalMilliseconds(backoff.initialIntervalMs),
      max_interval_ms: decimalMilliseconds(backoff.maxIntervalMs),
      randomization_factor: backoff.randomizationFactor,
      multiplier: backoff.multiplier,
      max_elapsed_time_ms:
        backoff.maxElapsedTimeMs === null
          ? null
          : decimalMilliseconds(backoff.maxElapsedTimeMs),
    },
  };
}

/** Convert only the editable duration controls to exact safe integers. */
export function channelFormPolicy(
  policy: ChannelDetailView['connection_policy'],
): ConnectionPolicy {
  const millis = (text: string) => {
    const value = Number(text);
    if (!Number.isSafeInteger(value) || value < 0)
      throw new RangeError('Channel duration exceeds the editable range');
    return value;
  };
  return {
    connectTimeoutMs: millis(policy.connect_timeout_ms),
    readTimeoutMs: millis(policy.read_timeout_ms),
    writeTimeoutMs: millis(policy.write_timeout_ms),
    backoff: {
      maxAttempts: policy.backoff.max_attempts,
      initialIntervalMs: millis(policy.backoff.initial_interval_ms),
      maxIntervalMs: millis(policy.backoff.max_interval_ms),
      randomizationFactor: policy.backoff.randomization_factor,
      multiplier: policy.backoff.multiplier,
      maxElapsedTimeMs:
        policy.backoff.max_elapsed_time_ms === null
          ? null
          : millis(policy.backoff.max_elapsed_time_ms),
    },
  };
}
export function channelDriverFields(
  value: ChannelDetailView['driver_config'],
): Record<string, any> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(
      'Channel driver configuration is not an editable object',
    );
  }
  return value;
}

type CreateChannelFields = Omit<
  ChannelEdit,
  'collectionType' | 'period' | 'reportType'
> & {
  collectionType: number;
  period?: null | number;
  reportType: number;
  status?: number;
};

function configurationFields(edit: CreateChannelFields) {
  return {
    name: edit.name,
    driver_id: Number(edit.driverId),
    collection_type: edit.collectionType,
    period: edit.period ?? null,
    report_type: edit.reportType,
    connection_policy: channelConnectionRequest(edit.connectionPolicy),
    driver_config: edit.driverConfig,
  };
}

export function channelCreateRequest(
  edit: CreateChannelFields,
): ChannelCreateRequest {
  return { ...configurationFields(edit), status: edit.status };
}

export function channelUpdateRequest(
  id: IdType,
  edit: ChannelEdit & { retainedDriverFields: string[] },
): ChannelUpdateRequest {
  return {
    ...configurationFields(edit),
    id: Number(id),
    retained_driver_fields: edit.retainedDriverFields,
  };
}
