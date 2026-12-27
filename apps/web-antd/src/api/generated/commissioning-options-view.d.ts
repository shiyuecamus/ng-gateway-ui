// Generated from the Rust management commissioning-options contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;

/**
 * Current authorization and resource boundaries. Offline file access remains independent.
 */
export interface CommissioningOptionsView {
  capacity: CapacityView;
  controls: boolean;
  drivers: InstalledDriver[];
  edit: boolean;
  isolated: boolean;
  max_candidates: number;
  max_input_bytes: DecimalU64;
  observe: boolean;
  page: number;
  publish: boolean;
  targets: LabEndpoint[];
  task_seconds: number;
  verify: boolean;
  workbook: WorkbookLimits;
}
/**
 * Storage classes have independent retention and admission policies.
 */
export interface CapacityView {
  edit_available: DecimalU64;
  evidence_bytes: OccupancyView;
  history_bytes: DecimalU64;
  onboarding: OccupancyView;
  onboarding_available: DecimalU64;
  original_bytes: OccupancyView;
  original_files: OccupancyView;
  preview_bytes: DecimalU64;
  previews: OccupancyView;
  publication_ceiling: DecimalU64;
  retirement_pending: boolean;
  source_bytes: OccupancyView;
}
/**
 * Aggregate capacity, with availability scoped to this operator.
 */
export interface OccupancyView {
  available: DecimalU64;
  limit: DecimalU64;
  used: DecimalU64;
}
/**
 * Capabilities of an actual installed artifact. They do not convey access rights.
 */
export interface InstalledDriver {
  browse: boolean;
  id: number;
  interrogate: boolean;
  isolated: boolean;
  methods: boolean;
  mms: boolean;
  name: string;
  observe: boolean;
  protocol: string;
  services: boolean;
  version: string;
}
/**
 * One explicit destination on an installation-controlled interface.
 */
export interface LabEndpoint {
  endpoint: string;
  protocol: string;
  requires_mms_tls: boolean;
}
/**
 * File, archive and decoded cell limits actually installed on this host.
 */
export interface WorkbookLimits {
  cells: DecimalU64;
  entry_bytes: DecimalU64;
  expanded_bytes: DecimalU64;
  file_bytes: DecimalU64;
  row_bytes: DecimalU64;
  rows: number;
}
