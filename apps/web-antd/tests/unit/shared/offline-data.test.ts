import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';

import { RequestClient } from '@vben/request';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import JsonViewer from '../../../../../packages/effects/common-ui/src/components/json-viewer/index.vue';
import Copyright from '../../../../../packages/effects/layouts/src/basic/copyright/copyright.vue';

vi.mock('@vben/locales', () => ({ $t: (key: string) => key }));

beforeEach(() => {
  vi.stubEnv('NG_GATEWAY', 'true');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('private console rendering and transport', () => {
  it('preserves URLs, escaped content and big integers as data, including nested branches', async () => {
    const body =
      '{"source":"https://outside.invalid/diagnosis","counter":9223372036854775807,"nested":{"markup":"<img src=//outside.invalid/hidden>"}}';
    const view = mount(JsonViewer, {
      props: { value: body, copyable: true, boxed: true },
    });
    expect(view.text()).toContain('https://outside.invalid/diagnosis');
    expect(view.text()).toContain('9223372036854775807');
    const branch = view.findAll('details').at(1);
    if (!branch) throw new Error('Nested JSON branch not found');
    const node = branch.element as HTMLDetailsElement;
    node.open = true;
    await branch.trigger('toggle');
    await nextTick();
    expect(view.text()).toContain('<img src=//outside.invalid/hidden>');
    expect(view.find('a, img, iframe').exists()).toBe(false);
    const write = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);
    await view.get('button').trigger('click');
    await flushPromises();
    expect(write).toHaveBeenCalledWith(body);
    expect(view.emitted('copied')).toHaveLength(1);
    view.unmount();
  });

  it('keeps copyright and filing text without constructing prefetchable links', () => {
    const view = mount(Copyright, {
      props: {
        companyName: 'Local works',
        companySiteLink: 'https://outside.invalid',
        icp: 'Filed',
        icpLink: 'https://filing.invalid',
      },
    });
    expect(view.text()).toContain('Local works');
    expect(view.text()).toContain('Filed');
    expect(view.find('a').exists()).toBe(false);
    view.unmount();
  });

  it('checks the composed request before credentials or a streaming request can be prepared', async () => {
    const request = new RequestClient({ baseURL: '/api' });
    const credentials = vi.fn((config) => config);
    request.addRequestInterceptor({ fulfilled: credentials });
    const fetch = vi.spyOn(globalThis, 'fetch');
    await expect(
      request.get('/user/page', { baseURL: 'https://wrong.invalid/api' }),
    ).rejects.toThrow('outside the gateway');
    await expect(request.get('https://wrong.invalid/api/user')).rejects.toThrow(
      'outside the gateway',
    );
    await expect(request.post('/../other')).rejects.toThrow(
      'outside the gateway',
    );
    await expect(
      request.postSSE('https://wrong.invalid/api/stream'),
    ).rejects.toThrow('outside the gateway');
    expect(credentials).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
