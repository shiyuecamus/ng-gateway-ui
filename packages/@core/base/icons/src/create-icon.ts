import type { Component } from 'vue';

import { defineComponent, h } from 'vue';

/** Bind the named components and the renderer to the same icon source. */
export function iconFactory(renderer: Component) {
  return (icon: string) =>
    defineComponent({
      name: `Icon-${icon}`,
      inheritAttrs: false,
      setup(_, { attrs }) {
        return () => h(renderer, { ...attrs, icon });
      },
    });
}
