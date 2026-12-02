import type { EngineeringContractRequest } from '../../src/api/generated/engineering-contract-request';
import type { EngineeringContractView } from '../../src/api/generated/engineering-contract-view';

export const channel: EngineeringContractRequest = { channel_id: 7 };
// @ts-expect-error The path parameter is the canonical management channel identifier.
export const invalid: EngineeringContractRequest = { channelId: 7 };

export function currentPart(view: EngineeringContractView) {
  return view?.contract.parts[0]?.part ?? null;
}
