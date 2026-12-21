import { flushPromises, mount } from '@vue/test-utils';
import { h, nextTick } from 'vue';

import { IconifyIcon } from '@vben/icons';

import { parseAst } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMenuIcons, prepareMenuIcons } from '#/shared/icons/catalog';
import IconPicker from '#/shared/icons/icon-picker.vue';
import { indexChoices, searchIcons } from '#/shared/icons/search';

vi.mock('@vben/locales', () => ({ $t: (key: string) => key }));

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    expect(url).toBe('/json/gateway-icon-library.json');
    expect(options).toMatchObject({ mode: 'same-origin', redirect: 'error' });
    const { iconCatalog } = await import('../../../build/icons');
    const { library: icons, choices } = iconCatalog();
    return Response.json({ choices, icons });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('offline icon catalog', () => {
  it('requires every static control in the initial payload', async () => {
    const { checkControlIcons } = await import('../../../build/icons');
    checkControlIcons(
      'user.ts',
      parseAst("export default { icon: 'lucide:edit' } // 'carbon:workspace'"),
    );
    expect(() =>
      checkControlIcons(
        'button.vue',
        parseAst("h(Icon, {icon: 'lucide:missing-control'})"),
      ),
    ).toThrow('button.vue: missing offline control lucide:missing-control');
  });
  it('renders actual paths for the installed menu and the upstream edit alias before opening the picker', () => {
    const home = mount(IconifyIcon, { props: { icon: 'ic:baseline-home' } });
    expect(home.get('path').attributes('d')).toMatch(/^M10 20v-6h4v6/);
    const edit = mount(IconifyIcon, { props: { icon: 'lucide:edit' } });
    expect(edit.findAll('path').map((path) => path.attributes('d'))).toEqual([
      expect.stringMatching(/^M12 3H5/),
      expect.stringMatching(/^M18\.375 2\.625/),
    ]);
    home.unmount();
    edit.unmount();
  });

  it('loads the approved library for an ordinary user with a nested menu and keeps unknown IDs inert', async () => {
    const original = [
      {
        component: 'BasicLayout',
        path: '/devices',
        children: [
          {
            component: 'view',
            path: '/devices/detail',
            meta: { title: 'Detail', icon: 'lucide:radio-tower' },
          },
          {
            component: 'view',
            path: '/devices/old',
            meta: { title: 'Old', icon: 'https://retired.invalid/missing.svg' },
          },
        ],
      },
    ];
    const menus = await prepareMenuIcons(original);
    expect(menus).toBe(original);
    const tower = mount(IconifyIcon, { props: { icon: 'lucide:radio-tower' } });
    expect(tower.find('path').exists()).toBe(true);
    expect(tower.attributes('data-icon-fallback')).toBeUndefined();
    for (const icon of [
      'https://retired.invalid/missing.svg',
      'mdi:unknown-legacy-name',
      '__proto__',
    ]) {
      const view = mount(IconifyIcon, { props: { icon } });
      expect(view.find('[data-icon-fallback]').exists()).toBe(true);
      expect(view.find('img').exists()).toBe(false);
      view.unmount();
    }
    const action = mount(IconifyIcon, {
      props: { icon: 'lucide:missing' },
      slots: { default: () => h('span', 'Delete') },
    });
    expect(action.text()).toBe('Delete');
    expect(fetch).toHaveBeenCalledTimes(1);
    action.unmount();
    tower.unmount();
  });

  it('selects canonical names and industrial SVGs without exposing hidden entries or duplicates', async () => {
    const names = await loadMenuIcons();
    const legacy = mount(IconifyIcon, {
      props: { icon: 'lucide:activity-square' },
    });
    expect(legacy.find('path').exists()).toBe(true);
    expect(names).not.toContain('lucide:activity-square');
    legacy.unmount();
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining([
        'mdi:chip',
        'ic:baseline-home',
        'lucide:network',
        'svg:device',
        'lucide:square-pen',
      ]),
    );
    for (const name of [
      'lucide:edit',
      'lucide:area-chart',
      'svg:avatar-1',
      'svg:github',
    ])
      expect(names).not.toContain(name);
    const index = indexChoices(names);
    expect(
      searchIcons(index, 'network', '网络诊断').map((item) => item.id),
    ).toContain('lucide:network');
    expect(
      searchIcons(index, 'devices', 'device').map((item) => item.id),
    ).toContain('svg:device');
    expect(
      searchIcons(index, 'all', '  RADIO  Tower ').map((item) => item.id),
    ).toContain('lucide:radio-tower');
    expect(searchIcons(index, 'all', 'https://remote.invalid')).toEqual([]);
  });

  it('keeps the original value until explicit selection or clearing', async () => {
    const element = mount(IconPicker, {
      attachTo: document.body,
      props: { value: 'retired:unknown' },
    });
    await flushPromises();
    const trigger = element.get('button[aria-haspopup="dialog"]');
    await trigger.trigger('click');
    await flushPromises();
    // Ant Design teleports the dialog outside of the form element.
    const input = await vi.waitFor(() => {
      const field = document.querySelector<HTMLInputElement>(
        'input[placeholder="icons.search"]',
      );
      if (!field) throw new Error('Missing icon search input');
      return field;
    });
    input.value = '网络诊断';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(element.emitted('update:value')).toBeUndefined();
    const selected = document.querySelector<HTMLButtonElement>(
      'button[aria-label="lucide:network"]',
    );
    expect(selected?.querySelector('svg rect')).toBeTruthy();
    selected?.click();
    expect(element.emitted('update:value')).toEqual([['lucide:network']]);
    expect(element.emitted('change')).toEqual([['lucide:network']]);
    await element.setProps({ value: 'lucide:network' });
    await element.get('button[aria-label="icons.clear"]').trigger('click');
    expect(element.emitted('update:value')).toEqual([['lucide:network'], ['']]);
    element.unmount();
  });

  it('shares a pending load and retries failed or incomplete data without overwriting controls', async () => {
    vi.resetModules();
    const { loadMenuIcons: load } = await import('#/shared/icons/catalog');
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));
    const pending = load();
    expect(load()).toBe(pending);
    await expect(pending).rejects.toThrow('503');
    const invalid = {
      external: {
        choices: ['lucide:radio-tower'],
        icons: {
          'lucide:radio-tower': {
            body: '<image href="https://outside.invalid/tower.svg"/>',
          },
        },
      },
      override: {
        choices: ['lucide:edit'],
        icons: { 'lucide:edit': { body: '<path/>' } },
      },
      missing: {
        choices: ['lucide:missing'],
        icons: { 'lucide:extra': { body: '<path/>' } },
      },
    };
    for (const [reason, payload] of Object.entries(invalid)) {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json(payload));
      await expect(load(), reason).rejects.toThrow(
        'Invalid local icon library',
      );
    }
    await expect(load()).resolves.toContain('lucide:network');
    await load();
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});
