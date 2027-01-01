import type {
  ConnectionStateView,
  MetricsDuration,
} from '@vben/types/generated/ws-metrics-view';
import type { MetricsSnapshotMessage } from '@vben/types/metrics';

import { validStreamTime } from './use-gateway-ws';

function unsigned(...values: string[]) {
  return values.every(
    (value) =>
      typeof value === 'string' &&
      /^(?:0|[1-9]\d{0,19})$/.test(value) &&
      (value.length < 20 || value <= '18446744073709551615'),
  );
}

function signed(value: string) {
  return (
    typeof value === 'string' &&
    /^(?:0|-?[1-9]\d{0,18})$/.test(value) &&
    BigInt.asIntN(64, BigInt(value)) === BigInt(value)
  );
}

function times(...values: (null | string)[]) {
  return values.every((value) => value === null || validStreamTime(value));
}

function duration(value: MetricsDuration) {
  return (
    value &&
    signed(value.seconds) &&
    Number.isInteger(value.nanoseconds) &&
    Math.abs(value.nanoseconds) < 1_000_000_000
  );
}

function connection(state: ConnectionStateView) {
  const { backoff, budget, last_failure: failure } = state;
  return (
    unsigned(
      state.attempt,
      state.emitted_at_unix_ms,
      state.phase_entered_at_unix_ms,
    ) &&
    [
      'Connected',
      'Connecting',
      'Disconnected',
      'Failed',
      'Initializing',
      'Reconnecting',
    ].includes(state.phase) &&
    typeof budget.exhausted === 'boolean' &&
    (budget.remaining_hint === null ||
      Number.isInteger(budget.remaining_hint)) &&
    (backoff === null ||
      (unsigned(backoff.secs) &&
        Number.isInteger(backoff.nanos) &&
        backoff.nanos >= 0 &&
        backoff.nanos < 1_000_000_000)) &&
    (failure === null ||
      (typeof failure.summary === 'string' &&
        (failure.code === null || typeof failure.code === 'string') &&
        ['Fatal', 'Retryable', 'ShutdownIncomplete', 'Stop'].includes(
          failure.kind,
        ) &&
        ['Connect', 'Init', 'Run'].includes(failure.phase)))
  );
}

function validPayload(message: MetricsSnapshotMessage) {
  switch (message.scope) {
    case 'app': {
      const {
        actor_state,
        app_id,
        connection_state,
        metrics: m,
        name,
        plugin_id,
      } = message.data;
      return (
        message.id === app_id &&
        Number.isInteger(actor_state) &&
        Number.isInteger(plugin_id) &&
        typeof name === 'string' &&
        connection(connection_state) &&
        unsigned(m.errors, m.messages_dropped, m.messages_sent, m.retries) &&
        Number.isFinite(m.avg_latency_ms) &&
        times(m.last_error, m.last_sent)
      );
    }
    case 'channel': {
      const {
        channel_id,
        control_metrics: c,
        created_at,
        device_count,
        driver_name,
        last_activity,
        metrics: m,
        name,
        state,
      } = message.data;
      return (
        message.id === channel_id &&
        typeof name === 'string' &&
        typeof driver_name === 'string' &&
        connection(state) &&
        typeof created_at === 'string' &&
        typeof last_activity === 'string' &&
        times(
          created_at,
          last_activity,
          m.last_report_at,
          m.last_state_change_at,
        ) &&
        unsigned(
          device_count,
          m.bytes_received,
          m.bytes_sent,
          m.connect_failed_count,
          m.disconnect_count,
          m.failed_operations,
          m.point_read_fail_total,
          m.point_read_success_total,
          m.point_read_timeout_total,
          m.report_publish_dropped_total,
          m.report_publish_fail_total,
          m.report_publish_success_total,
          m.successful_operations,
          m.total_operations,
        ) &&
        Number.isInteger(m.reconnection_count) &&
        duration(m.average_response_time) &&
        duration(m.last_operation_time) &&
        (c === null ||
          c === undefined ||
          (unsigned(
            c.execute_fail_total,
            c.execute_success_total,
            c.execute_timeout_total,
            c.write_fail_total,
            c.write_success_total,
            c.write_timeout_total,
          ) &&
            [
              c.execute_avg_ms,
              c.write_execute_avg_ms,
              c.write_queue_wait_avg_ms,
            ].every((value) => Number.isFinite(value))))
      );
    }
    case 'device': {
      const ids = new Set<number>();
      if (!Array.isArray(message.data.rows)) return false;
      for (const r of message.data.rows) {
        if (
          r.channel_id !== message.id ||
          !Number.isInteger(r.device_id) ||
          r.device_id <= 0 ||
          ids.has(r.device_id) ||
          typeof r.device_name !== 'string' ||
          typeof r.device_type !== 'string' ||
          !Number.isInteger(r.status) ||
          (r.runtime_state !== undefined &&
            r.runtime_state !== null &&
            !['active', 'error', 'inactive', 'maintenance'].includes(
              r.runtime_state,
            )) ||
          !unsigned(
            r.avg_collect_latency_ms,
            r.collect_fail_total,
            r.collect_success_total,
            r.collect_timeout_total,
            r.last_activity_ms,
            r.last_collect_latency_ms,
            r.last_report_ms,
            r.report_dropped_total,
            r.report_fail_total,
            r.report_success_total,
          )
        )
          return false;
        ids.add(r.device_id);
      }
      return true;
    }
    case 'global': {
      const {
        collector_metrics: c,
        metrics: g,
        northward_metrics: n,
        southward_metrics: s,
        system_info: i,
        version,
        state,
      } = message.data;
      return (
        !('id' in message) &&
        typeof version === 'string' &&
        (typeof state === 'string'
          ? [
              'initializing',
              'maintenance',
              'paused',
              'pausing',
              'running',
              'stopped',
              'stopping',
              'uninitialized',
            ].includes(state)
          : typeof state.error.message === 'string' &&
            typeof state.error.recoverable === 'boolean') &&
        unsigned(
          c.active_tasks,
          c.available_permits,
          c.current_permits,
          c.failed_collections,
          c.retries_error_total,
          c.retries_timeout_total,
          c.retries_total,
          c.successful_collections,
          c.timeout_collections,
          c.total_collections,
          g.active_devices,
          g.active_tasks,
          g.connected_channels,
          g.failed_collections,
          g.memory_usage,
          g.network_bytes_received,
          g.network_bytes_sent,
          g.successful_collections,
          g.timeout_collections,
          g.total_channels,
          g.total_collections,
          g.total_data_points,
          g.total_devices,
          g.total_errors,
          n.active_apps,
          n.routing_errors,
          n.total_apps,
          n.total_data_routed,
          n.total_events_received,
          s.active_devices,
          s.connected_channels,
          s.total_actions,
          s.total_channels,
          s.total_data_points,
          s.total_devices,
          i.cpu_cores,
          i.total_disk,
          i.total_memory,
          i.used_disk,
          i.used_memory,
        ) &&
        duration(g.uptime) &&
        times(g.last_update, n.last_update, s.last_update) &&
        [
          c.average_collection_time_ms,
          c.batch_efficiency,
          g.average_collection_time_ms,
          g.cpu_usage,
          g.error_rate,
          s.average_points_per_device,
          i.cpu_usage_percent,
          i.disk_usage_percent,
          i.memory_usage_percent,
        ].every((value) => Number.isFinite(value)) &&
        (i.hostname === null || typeof i.hostname === 'string') &&
        typeof i.os_arch === 'string' &&
        typeof i.os_type === 'string'
      );
    }
    default: {
      return false;
    }
  }
}

export function validateMetrics(message: MetricsSnapshotMessage) {
  const ts = Number(message.ts);
  if (
    !signed(message.ts) ||
    !Number.isSafeInteger(ts) ||
    !Number.isFinite(new Date(ts).getTime()) ||
    !validPayload(message)
  ) {
    throw new Error('Invalid metrics snapshot');
  }
  return ts;
}
