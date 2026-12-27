import type { CommissioningReviewRequest } from '../../src/api/generated/commissioning-review-request';
import type { CommissioningReviewView } from '../../src/api/generated/commissioning-review-view';

const command: CommissioningReviewRequest = {
  expected_draft_rev: '9007199254740993',
};
const forged: CommissioningReviewRequest = {
  ...command,
  // @ts-expect-error Untrusted callers cannot provide execution or verification evidence.
  reported_success: true,
};
declare const result: CommissioningReviewView;
const limit: string = result.preview_digest;
void [command, forged, limit];
const recipient: string | undefined = result.applications[0]?.revision;
const released: number = result.retired_grants;
const stale: number = result.stale_feedback;
const blocked: CommissioningReviewView['storage'] = {
  fits: false,
  permanent_growth: '3236',
  permanent_after: '26014',
  projected: '26014',
  ceiling: '24576',
  onboarding_reserve: '4096',
  editing_reserve: '4096',
  remaining: '0',
  shortfall: '1438',
};
// @ts-expect-error Eligibility cannot be supplied as a textual claim.
const pretend: CommissioningReviewView['storage']['fits'] = 'false';
void [recipient, released, stale, blocked, pretend];
