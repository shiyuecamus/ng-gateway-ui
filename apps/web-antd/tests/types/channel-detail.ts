import type { ChannelDetailRequest } from '../../src/api/generated/channel-detail-request';
import type { ChannelDetailView } from '../../src/api/generated/channel-detail-view';

export const path: ChannelDetailRequest = { id: 3 };
export function active(channel: ChannelDetailView) {
  return channel.configuration?.applied_revision;
}
