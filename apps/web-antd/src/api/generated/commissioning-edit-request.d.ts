// Generated from the Rust management commissioning-edit contract.

/**
 * Required on every form, status change, deletion and workbook proposal.
 * Each id@revision pair comes from the original editing view, in ascending order.
 * Only creation of a channel uses the literal "new".
 */
export interface CommissioningEditRequest {
  expected: string;
  request_id: string;
}
