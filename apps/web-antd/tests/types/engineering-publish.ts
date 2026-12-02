import type { EngineeringPublishRequest } from '../../src/api/generated/engineering-publish-request';
import type { EngineeringPublishView } from '../../src/api/generated/engineering-publish-view';

import { proposal } from './engineering-publication';

const preview_digest = 'ab'.repeat(32);
export const publish: EngineeringPublishRequest = { proposal, preview_digest };
export const invalid: EngineeringPublishRequest = {
  proposal,
  // @ts-expect-error The retired digest property cannot select a reviewed preview.
  previewDigest: preview_digest,
};

export function actualState(view: EngineeringPublishView) {
  return {
    state: view.configuration.state,
    revision: BigInt(view.publication.desired_revision),
  };
}
