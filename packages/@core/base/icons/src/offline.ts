import type { IconifyIcon as IconData } from '@iconify/vue/offline';

import { defineComponent, h, shallowReactive } from 'vue';

import { Icon } from '@iconify/vue/offline';

import { iconFactory } from './create-icon';
import { IconDefault } from './lucide';

export * from './lucide';
export type { IconData as IconifyIconStructure };

export const supportsRemoteIcons = false;

// The gateway registers trusted build inputs only. Strings from a menu, history
// or a form are opaque keys, never image URLs or arbitrary SVG bodies.
const icons = shallowReactive(new Map<string, IconData>());

export function addIcon(name: string, data: IconData) {
  icons.set(name, data);
}

export function listIcons(provider = '', prefix?: string) {
  if (provider) return [];
  return [...icons.keys()].filter(
    (key) => !prefix || key.startsWith(`${prefix}:`),
  );
}

export const IconifyIcon = defineComponent({
  name: 'OfflineIcon',
  inheritAttrs: false,
  props: { icon: { required: true, type: String } },
  setup(props, { attrs, slots }) {
    return () => {
      const icon = icons.get(props.icon);
      if (!icon) {
        return (
          slots.default?.() ??
          h(IconDefault, { ...attrs, 'data-icon-fallback': '' })
        );
      }
      return h(Icon, { ...attrs, icon, 'data-icon': props.icon });
    };
  },
});

export const createIconifyIcon = iconFactory(IconifyIcon);
