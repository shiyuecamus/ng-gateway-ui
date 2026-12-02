import type {
  ChannelInfo,
  ConnectionPolicy,
  IdType,
  RetryPolicy,
} from '@vben/types';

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

export function channelUpdateRequest(
  id: IdType,
  edit: ChannelEdit,
): ChannelUpdateRequest {
  return {
    id: Number(id),
    name: edit.name,
    driver_id: Number(edit.driverId),
    collection_type: edit.collectionType,
    period: edit.period,
    report_type: edit.reportType,
    connection_policy: channelConnectionRequest(edit.connectionPolicy),
    driver_config: edit.driverConfig,
  };
}
