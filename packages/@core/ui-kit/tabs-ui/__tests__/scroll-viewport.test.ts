import { createApp, h, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import { useTabsViewScroll } from '../src/use-tabs-view-scroll';

it('forgets an old viewport when the tab style replaces its scrollbar', async () => {
  let tabs!: ReturnType<typeof useTabsViewScroll>;
  const app = createApp({
    setup() {
      tabs = useTabsViewScroll({});
      return () => h('div');
    },
  });
  app.mount(document.createElement('div'));
  try {
    await nextTick();
    const root = document.createElement('div');
    tabs.scrollbarRef.value = { $el: root };
    await tabs.initScrollbar();
    expect(tabs.showScrollButton.value).toBe(false);

    const viewport = document.createElement('div');
    viewport.dataset.rekaScrollAreaViewport = '';
    root.append(viewport);
    Object.defineProperty(root, 'clientWidth', { value: 80 });
    Object.defineProperty(viewport, 'scrollWidth', { value: 200 });
    const scroll = vi.spyOn(viewport, 'scrollBy').mockImplementation(() => {});
    await tabs.initScrollbar();
    expect(tabs.showScrollButton.value).toBe(true);
    const wheel = new WheelEvent('wheel', { deltaY: 7 });
    tabs.handleWheel(wheel);
    expect(scroll).toHaveBeenCalledWith({ left: 21 });

    viewport.remove();
    await tabs.initScrollbar();
    expect(tabs.showScrollButton.value).toBe(false);
    tabs.handleWheel(wheel);
    expect(scroll).toHaveBeenCalledTimes(1);
  } finally {
    app.unmount();
  }
});
