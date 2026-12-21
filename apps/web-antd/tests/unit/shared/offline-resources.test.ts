import {
  gatewayApiRoot,
  gatewayUrl,
  requireGatewayEndpoint,
} from '@vben/utils';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  defaultAvatar,
  fetchBrandingPublic,
  userAvatar,
} from '#/shared/branding';

import { checkResource } from '../../../build/verify-offline.mjs';

afterEach(() => vi.unstubAllGlobals());

describe('gateway resource boundaries', () => {
  it('keeps local pictures and discards missing, remote or active profile references before loading', () => {
    const origin = window.location.origin;
    for (const raw of [
      null,
      undefined,
      '',
      ' ',
      'https://qmplusimg.henrongyi.top/gva_header.jpg',
      '//outside.invalid/avatar.jpg',
      'https://user:pass@outside.invalid/avatar',
      'data:text/html,bad',
      'javascript:void 0',
      String.raw`/\outside.invalid/picture`,
    ]) {
      expect(userAvatar(raw)).toBe(defaultAvatar);
    }
    expect(userAvatar(' /static/operator.webp?v=2 ')).toBe(
      `${origin}/static/operator.webp?v=2`,
    );
    expect(gatewayUrl(`${origin}/static/logo.png`)?.origin).toBe(origin);
  });

  it('validates the actual origin and API prefix, including proxy and redirect-like inputs', () => {
    expect(gatewayApiRoot(`${window.location.origin}/proxy/api/`)).toBe(
      '/proxy/api',
    );
    expect(gatewayApiRoot('/api')).toBe('/api');
    for (const root of [
      '//outside.invalid',
      'https://outside.invalid/api',
      '/api?x=1',
      '/api#x',
      'blob:bad',
      'api',
      '',
    ]) {
      expect(() => gatewayApiRoot(root)).toThrow();
    }
    requireGatewayEndpoint('/api', '/api/user/page');
    for (const target of [
      'https://outside.invalid/api',
      '//outside.invalid',
      '/api/../x',
      '/api-other',
      String.raw`/\outside.invalid`,
    ]) {
      expect(() => requireGatewayEndpoint('/api', target)).toThrow();
    }
  });

  it('never turns a branding metadata value into a new network destination', async () => {
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        title: 'Plant',
        logoUrl: 'https://retired.invalid/logo.png',
        faviconUrl: '/branding/favicon.ico',
      }),
    );
    vi.stubGlobal('fetch', fetch);
    expect(await fetchBrandingPublic()).toMatchObject({
      title: 'Plant',
      logoUrl: undefined,
      faviconUrl: '/branding/favicon.ico',
    });
    expect(fetch).toHaveBeenCalledWith(
      '/branding.json',
      expect.objectContaining({ mode: 'same-origin', redirect: 'error' }),
    );
  });

  it('rejects external references even in deferred resources and allows inert identifiers', () => {
    for (const [file, source] of [
      ['index.html', '<link rel="preconnect" href="//outside.invalid">'],
      ['index.html', '<script>send()</script>'],
      ['logo.svg', '<svg><image href="https://outside.invalid/image"/></svg>'],
      ['style.css', '@import "https://outside.invalid/external.css";'],
      ['style.css', '.x { background: url(//outside.invalid/p.png) }'],
      [
        'manifest.webmanifest',
        '{"icons":[{"src":"https://outside.invalid/app.png"}]}',
      ],
      ['sw.js', 'importScripts("https://outside.invalid/x")'],
      ['chunk.js', 'new WebSocket("wss://outside.invalid")'],
      ['chunk.js', 'fetch("https://" + "outside.invalid/x")'],
      ['chunk.js', 'const provider = "https://api.simplesvg.com";'],
      [
        '_app.config.js',
        'window.runtime = {VITE_GLOB_API_URL: "https://outside.invalid/api"}',
      ],
    ])
      expect(() => checkResource(file, source)).toThrow();
    checkResource(
      'index.html',
      '<script src="/app.js"></script><img src="/local.webp">',
    );
    checkResource(
      'logo.svg',
      '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(#gradient)"/></svg>',
    );
    checkResource(
      'style.css',
      '.x{src:url(data:application/x-font-woff2;base64,dA==)}',
    );
    checkResource(
      'app.js',
      'const schema = "https://json-schema.org/schema"; fetch("/api/user/userinfo")',
    );
  });
});
