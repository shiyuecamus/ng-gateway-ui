// Generated from the Rust management ws-metrics contract.

/**
 * Subscription acknowledgments and coalesced snapshots for an authorized connection.
 */
export type WsMetricsView =
  | {
      /**
       * Selected resource identity when applicable.
       */
      id: null | number;
      /**
       * Request that changed the selection.
       */
      request_id: string;
      /**
       * Affected scope, absent when all selections are removed.
       */
      scope: MetricsScope | null;
      subscription_id: string;
      type: 'subscribed';
    }
  | {
      data: AppStatsView;
      /**
       * Selected application identity.
       */
      id: number;
      /**
       * Selection that owns this observation.
       */
      request_id: string;
      scope: 'app';
      subscription_id: string;
      /**
       * One independent, fully applied snapshot per transfer.
       */
      transfer_id: string;
      /**
       * Gateway observation time as Unix milliseconds.
       */
      ts: string;
      type: 'snapshot';
    }
  | {
      data: ChannelStatsView;
      /**
       * Selected channel identity.
       */
      id: number;
      /**
       * Selection that owns this observation.
       */
      request_id: string;
      scope: 'channel';
      subscription_id: string;
      /**
       * One independent, fully applied snapshot per transfer.
       */
      transfer_id: string;
      /**
       * Gateway observation time as Unix milliseconds.
       */
      ts: string;
      type: 'snapshot';
    }
  | {
      data: DeviceRows;
      /**
       * Channel identity used for the device selection.
       */
      id: number;
      /**
       * Selection that owns this observation.
       */
      request_id: string;
      scope: 'device';
      subscription_id: string;
      /**
       * One independent, fully applied snapshot per transfer.
       */
      transfer_id: string;
      /**
       * Gateway observation time as Unix milliseconds.
       */
      ts: string;
      type: 'snapshot';
    }
  | {
      data: GatewayStatusView;
      /**
       * Selection that owns this observation.
       */
      request_id: string;
      scope: 'global';
      subscription_id: string;
      /**
       * One independent, fully applied snapshot per transfer.
       */
      transfer_id: string;
      /**
       * Gateway observation time as Unix milliseconds.
       */
      ts: string;
      type: 'snapshot';
    };
/**
 * The resource scope of an authenticated metrics subscription.
 */
export type MetricsScope = 'app' | 'channel' | 'device' | 'global';
/**
 * The current runtime state of an initialized device.
 */
export type DeviceRuntimeView = 'active' | 'error' | 'inactive' | 'maintenance';

/**
 * Current gateway view.
 */
export interface GatewayStatusView {
  collector_metrics: CollectorMetricsView;
  metrics: GatewayMetricsView;
  northward_metrics: NorthwardMetricsView;
  southward_metrics: SouthwardMetricsView;
  /**
   * Gateway running state.
   */
  state:
    | 'initializing'
    | 'maintenance'
    | 'paused'
    | 'pausing'
    | 'running'
    | 'stopped'
    | 'stopping'
    | 'uninitialized'
    | {
        error: {
          /**
           * Operator-facing diagnostic from the gateway state.
           */
          message: string;
          /**
           * Whether the original failure is marked recoverable.
           */
          recoverable: boolean;
        };
      };
  system_info: SystemInfoView;
  /**
   * Gateway version.
   */
  version: string;
}
/**
 * Collection engine metrics snapshot.
 */
export interface CollectorMetricsView {
  /**
   * Number of active collection tasks.
   */
  active_tasks: string;
  /**
   * Available semaphore permits.
   */
  available_permits: string;
  /**
   * Average collection time in milliseconds.
   */
  average_collection_time_ms: number;
  /**
   * Batch processing efficiency.
   */
  batch_efficiency: number;
  /**
   * Current semaphore permits.
   */
  current_permits: string;
  /**
   * Total number of failed collections.
   */
  failed_collections: string;
  /**
   * Retries triggered by driver errors (cumulative).
   */
  retries_error_total: string;
  /**
   * Retries triggered by timeouts (cumulative).
   */
  retries_timeout_total: string;
  /**
   * Total retries performed by the collector (cumulative).
   */
  retries_total: string;
  /**
   * Total number of successful collections.
   */
  successful_collections: string;
  /**
   * Total number of timeouts.
   */
  timeout_collections: string;
  /**
   * Total number of collections started.
   */
  total_collections: string;
}
/**
 * Gateway-level aggregated metrics snapshot.
 */
export interface GatewayMetricsView {
  /**
   * Active devices.
   */
  active_devices: string;
  /**
   * Number of active collection tasks.
   */
  active_tasks: string;
  /**
   * Average collection time in milliseconds.
   */
  average_collection_time_ms: number;
  /**
   * Connected channels.
   */
  connected_channels: string;
  /**
   * Cpu usage.
   */
  cpu_usage: number;
  /**
   * Error rate (errors per minute).
   */
  error_rate: number;
  /**
   * Failed collections.
   */
  failed_collections: string;
  /**
   * Last update timestamp.
   */
  last_update: null | string;
  /**
   * Performance metrics.
   * Gateway process RSS memory in bytes (best-effort).
   */
  memory_usage: string;
  /**
   * Network bytes received.
   */
  network_bytes_received: string;
  /**
   * Network bytes sent.
   */
  network_bytes_sent: string;
  /**
   * Successful collections.
   */
  successful_collections: string;
  /**
   * Timeout collections.
   */
  timeout_collections: string;
  /**
   * Channel metrics.
   */
  total_channels: string;
  /**
   * Collection metrics.
   */
  total_collections: string;
  /**
   * Total data points.
   */
  total_data_points: string;
  /**
   * Device metrics.
   */
  total_devices: string;
  /**
   * Error metrics.
   */
  total_errors: string;
  uptime: MetricsDuration;
}
/**
 * System uptime.
 */
export interface MetricsDuration {
  /**
   * Signed fractional nanoseconds.
   */
  nanoseconds: number;
  /**
   * Whole seconds in canonical decimal text.
   */
  seconds: string;
}
/**
 * Northward (data forwarding) subsystem metrics snapshot.
 */
export interface NorthwardMetricsView {
  /**
   * Active apps.
   */
  active_apps: string;
  /**
   * Last update.
   */
  last_update: null | string;
  /**
   * Routing errors.
   */
  routing_errors: string;
  /**
   * Total apps.
   */
  total_apps: string;
  /**
   * Total data routed.
   */
  total_data_routed: string;
  /**
   * Total events received.
   */
  total_events_received: string;
}
/**
 * Southward (data collection) subsystem metrics snapshot.
 */
export interface SouthwardMetricsView {
  /**
   * Active devices.
   */
  active_devices: string;
  /**
   * Average points per device.
   */
  average_points_per_device: number;
  /**
   * Connected channels.
   */
  connected_channels: string;
  /**
   * Last update.
   */
  last_update: null | string;
  /**
   * Total actions.
   */
  total_actions: string;
  /**
   * Channel metrics.
   */
  total_channels: string;
  /**
   * Total data points.
   */
  total_data_points: string;
  /**
   * Device metrics.
   */
  total_devices: string;
}
/**
 * System information snapshot.
 */
export interface SystemInfoView {
  /**
   * Number of CPU cores.
   */
  cpu_cores: string;
  /**
   * CPU usage percentage (0-100).
   */
  cpu_usage_percent: number;
  /**
   * Disk usage percentage (0-100).
   */
  disk_usage_percent: number;
  /**
   * Hostname.
   */
  hostname: null | string;
  /**
   * Memory usage percentage (0-100).
   */
  memory_usage_percent: number;
  /**
   * Operating system architecture (e.g., "x86_64", "aarch64").
   */
  os_arch: string;
  /**
   * Operating system type (e.g., "Linux", "Windows", "macOS").
   */
  os_type: string;
  /**
   * Total disk space in bytes.
   */
  total_disk: string;
  /**
   * Total memory in bytes.
   */
  total_memory: string;
  /**
   * Used disk space in bytes.
   */
  used_disk: string;
  /**
   * Used memory in bytes.
   */
  used_memory: string;
}
/**
 * Current channel view.
 */
export interface ChannelStatsView {
  /**
   * Channel ID.
   */
  channel_id: number;
  /**
   * Optional control-plane metrics snapshot.
   */
  control_metrics?: ControlMetricsView | null;
  /**
   * Timestamps.
   */
  created_at: string;
  /**
   * Number of devices on this channel.
   */
  device_count: string;
  /**
   * Driver name.
   */
  driver_name: string;
  /**
   * Last activity.
   */
  last_activity: string;
  metrics: ChannelMetricsView;
  /**
   * Channel name.
   */
  name: string;
  state: ConnectionStateView;
}
/**
 * Write and execute activity for one channel.
 */
export interface ControlMetricsView {
  /**
   * Average driver execution time (ms), derived from histogram sum/count (best-effort).
   */
  execute_avg_ms: number;
  /**
   * Execute fail total.
   */
  execute_fail_total: string;
  /**
   * Execute success total.
   */
  execute_success_total: string;
  /**
   * Execute timeout total.
   */
  execute_timeout_total: string;
  /**
   * Average driver execution time (ms), derived from histogram sum/count (best-effort).
   */
  write_execute_avg_ms: number;
  /**
   * Write fail total.
   */
  write_fail_total: string;
  /**
   * Average queue wait time (ms), derived from histogram sum/count (best-effort).
   */
  write_queue_wait_avg_ms: number;
  /**
   * Write success total.
   */
  write_success_total: string;
  /**
   * Write timeout total.
   */
  write_timeout_total: string;
}
/**
 * Performance metrics snapshot.
 */
export interface ChannelMetricsView {
  average_response_time: MetricsDuration1;
  /**
   * Bytes received.
   */
  bytes_received: string;
  /**
   * Bytes sent.
   */
  bytes_sent: string;
  /**
   * Total times the channel entered `Failed(_)` (cumulative).
   */
  connect_failed_count: string;
  /**
   * Total disconnect transitions from `Connected` (cumulative).
   */
  disconnect_count: string;
  /**
   * Failed operations.
   */
  failed_operations: string;
  last_operation_time: MetricsDuration2;
  /**
   * Last successfully published report time (best-effort).
   */
  last_report_at: null | string;
  /**
   * Last connection state change time (best-effort).
   */
  last_state_change_at: null | string;
  /**
   * Total points read failed by collection (cumulative).
   */
  point_read_fail_total: string;
  /**
   * Total points read successfully by collection (cumulative).
   */
  point_read_success_total: string;
  /**
   * Total points read timed out by collection (cumulative).
   */
  point_read_timeout_total: string;
  /**
   * Reconnection count.
   */
  reconnection_count: number;
  /**
   * Total dropped publish attempts due to backpressure (QueueFull) (cumulative).
   */
  report_publish_dropped_total: string;
  /**
   * Total failed publish attempts (Closed/other) (cumulative).
   */
  report_publish_fail_total: string;
  /**
   * Total successful publish attempts from driver (cumulative).
   */
  report_publish_success_total: string;
  /**
   * Successful operations.
   */
  successful_operations: string;
  /**
   * Total southward I/O operations (collect + control-plane), best-effort.
   */
  total_operations: string;
}
/**
 * Average response time.
 */
export interface MetricsDuration1 {
  /**
   * Signed fractional nanoseconds.
   */
  nanoseconds: number;
  /**
   * Whole seconds in canonical decimal text.
   */
  seconds: string;
}
/**
 * Last operation time.
 */
export interface MetricsDuration2 {
  /**
   * Signed fractional nanoseconds.
   */
  nanoseconds: number;
  /**
   * Whole seconds in canonical decimal text.
   */
  seconds: string;
}
/**
 * Connection state.
 */
export interface ConnectionStateView {
  /**
   * Total attempts in the observed supervision loop.
   */
  attempt: string;
  /**
   * Current retry delay when available.
   */
  backoff: BackoffView | null;
  budget: RetryBudgetView;
  /**
   * Unix milliseconds when the snapshot was emitted.
   */
  emitted_at_unix_ms: string;
  /**
   * Last structured failure when available.
   */
  last_failure: ConnectionFailureView | null;
  /**
   * Phase reported by the connection owner.
   */
  phase:
    | 'Connected'
    | 'Connecting'
    | 'Disconnected'
    | 'Failed'
    | 'Initializing'
    | 'Reconnecting';
  /**
   * Unix milliseconds when the observed phase began.
   */
  phase_entered_at_unix_ms: string;
}
/**
 * Nonnegative duration with lossless seconds and a fractional nanosecond component.
 */
export interface BackoffView {
  /**
   * Fractional nanoseconds in addition to whole seconds.
   */
  nanos: number;
  /**
   * Whole seconds encoded as decimal text.
   */
  secs: string;
}
/**
 * Retry decision state for the observed snapshot.
 */
export interface RetryBudgetView {
  /**
   * Whether the supervisor has exhausted its budget.
   */
  exhausted: boolean;
  /**
   * Estimated remaining attempt count when known.
   */
  remaining_hint: null | number;
}
/**
 * Operator-facing diagnostic from the actual connection owner.
 */
export interface ConnectionFailureView {
  /**
   * Optional diagnostic identifier.
   */
  code: null | string;
  /**
   * Stable supervisor classification.
   */
  kind: 'Fatal' | 'Retryable' | 'ShutdownIncomplete' | 'Stop';
  /**
   * Phase reported by the connection owner.
   */
  phase: 'Connect' | 'Init' | 'Run';
  /**
   * Original admitted diagnostic text.
   */
  summary: string;
}
/**
 * Current application view.
 */
export interface AppStatsView {
  /**
   * App actor state (lifecycle: starting/running/stopping).
   */
  actor_state: number;
  /**
   * App ID.
   */
  app_id: number;
  connection_state: ConnectionStateView1;
  metrics: AppMetricsView;
  /**
   * App name.
   */
  name: string;
  /**
   * Plugin ID.
   */
  plugin_id: number;
}
/**
 * Unified connection state snapshot for this app (plugin supervision loop).
 */
export interface ConnectionStateView1 {
  /**
   * Total attempts in the observed supervision loop.
   */
  attempt: string;
  /**
   * Current retry delay when available.
   */
  backoff: BackoffView | null;
  budget: RetryBudgetView;
  /**
   * Unix milliseconds when the snapshot was emitted.
   */
  emitted_at_unix_ms: string;
  /**
   * Last structured failure when available.
   */
  last_failure: ConnectionFailureView | null;
  /**
   * Phase reported by the connection owner.
   */
  phase:
    | 'Connected'
    | 'Connecting'
    | 'Disconnected'
    | 'Failed'
    | 'Initializing'
    | 'Reconnecting';
  /**
   * Unix milliseconds when the observed phase began.
   */
  phase_entered_at_unix_ms: string;
}
/**
 * Performance metrics snapshot.
 */
export interface AppMetricsView {
  /**
   * Avg latency ms.
   */
  avg_latency_ms: number;
  /**
   * Errors.
   */
  errors: string;
  /**
   * Last error.
   */
  last_error: null | string;
  /**
   * Last sent.
   */
  last_sent: null | string;
  /**
   * Messages dropped.
   */
  messages_dropped: string;
  /**
   * Messages sent.
   */
  messages_sent: string;
  /**
   * Retries.
   */
  retries: string;
}
/**
 * Rows borrowed by the live serializer.
 */
export interface DeviceRows {
  rows: DeviceStatsView[];
}
/**
 * One permitted device row with its current collection metrics.
 */
export interface DeviceStatsView {
  /**
   * EWMA of collection latency (best-effort), milliseconds.
   */
  avg_collect_latency_ms: string;
  /**
   * Channel id.
   */
  channel_id: number;
  /**
   * Collect fail total.
   */
  collect_fail_total: string;
  /**
   * Collect success total.
   */
  collect_success_total: string;
  /**
   * Collect timeout total.
   */
  collect_timeout_total: string;
  /**
   * Device id.
   */
  device_id: number;
  /**
   * Device name.
   */
  device_name: string;
  /**
   * Device type.
   */
  device_type: string;
  /**
   * Unix timestamp in milliseconds (best-effort).
   */
  last_activity_ms: string;
  /**
   * Last collection latency (best-effort), milliseconds.
   */
  last_collect_latency_ms: string;
  /**
   * Unix timestamp in milliseconds (best-effort).
   */
  last_report_ms: string;
  /**
   * Report dropped total.
   */
  report_dropped_total: string;
  /**
   * Report fail total.
   */
  report_fail_total: string;
  /**
   * Report success total.
   */
  report_success_total: string;
  /**
   * Runtime state.
   */
  runtime_state?: DeviceRuntimeView | null;
  /**
   * Administrative status of the device.
   */
  status: number;
}
