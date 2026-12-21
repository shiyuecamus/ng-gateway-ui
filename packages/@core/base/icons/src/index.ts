import { Icon } from '@iconify/vue';

import { iconFactory } from './create-icon';

export const createIconifyIcon = iconFactory(Icon);
export const supportsRemoteIcons = true;

export * from './lucide';

export type { IconifyIcon as IconifyIconStructure } from '@iconify/vue';
export {
  addCollection,
  addIcon,
  Icon as IconifyIcon,
  listIcons,
} from '@iconify/vue';
