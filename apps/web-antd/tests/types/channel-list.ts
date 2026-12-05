import type { ChannelListRequest } from '../../src/api/generated/channel-list-request';
import type { ChannelListView } from '../../src/api/generated/channel-list-view';

export const query: ChannelListRequest = {
  sort_by: 'name',
  sort_order: 'desc',
};
export function names(channels: ChannelListView) {
  return channels.map(({ name }) => name);
}
