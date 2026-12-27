// Generated from the Rust management lifecycle contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
/**
 * Signed metrics values keep their exact decimal representation on the wire.
 */
export type DecimalI64 = string;
/**
 * Identity of a supervised owner; process UUIDs and numeric resource IDs stay distinct.
 */
export type TaskOwnerView =
  | {
      [k: string]: undefined | unknown;
      id: number;
      kind: 'application';
    }
  | {
      [k: string]: undefined | unknown;
      id: number;
      kind: 'channel';
    }
  | {
      [k: string]: undefined | unknown;
      id: string;
      kind: 'process';
    };

/**
 * Capabilities and supervised instances from the running installation.
 * Staged, active and retiring model charges share the managed aggregate with runtime storage.
 */
export interface LifecycleView {
  channels: DecimalU64;
  configuration_ready: boolean;
  connected_channels: DecimalU64;
  control_ready: boolean;
  driver_model_bytes_limit: DecimalU64;
  driver_model_bytes_used: DecimalU64;
  live: boolean;
  managed_bytes_limit: DecimalU64;
  managed_bytes_used: DecimalU64;
  management_ready: boolean;
  persistence_ready: boolean;
  phase: string;
  previous_run: null | PriorRunView;
  run_id: null | string;
  runtime_bytes_limit: DecimalU64;
  runtime_bytes_used: DecimalU64;
  startup_stage: string;
  tasks: TaskView[];
}
/**
 * A missing terminal receipt leaves the prior process unconfirmed even if its producer watermark exists.
 */
export interface PriorRunView {
  deliveries: DeliveryDrainView | null;
  forwarding: ForwardingView | null;
  outcome: string;
  run_id: string;
  started_at_ms: DecimalI64;
}
/**
 * Actual completion boundaries for work already issued at the retirement fence.
 */
export interface DeliveryDrainView {
  applied_locally: DecimalU64;
  broker_acknowledged: DecimalU64;
  captured: DecimalU64;
  not_applicable: DecimalU64;
  rejected: DecimalU64;
  transport_flushed: DecimalU64;
  unconfirmed: DecimalU64;
}
/**
 * Local forwarding evidence through producer retirement.
 */
export interface ForwardingView {
  final_dispatches: DecimalU64;
  fully_admitted_dispatches: DecimalU64;
  publication_wakes: DecimalU64;
}
/**
 * One current instance or retained terminal, bound to its original owner and generation.
 */
export interface TaskView {
  cancellation: string;
  fault_scope: string;
  generation: DecimalU64;
  installed_at: string;
  lifetime: string;
  owner: TaskOwnerView;
  role: string;
  state: string;
}
