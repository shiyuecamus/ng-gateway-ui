import { gatewayUrl } from '@vben/utils';

import defaultAvatar from '#/assets/pro-avatar.webp';

const fallbackLogo = '/static/logo.png';

export { defaultAvatar, fallbackLogo };

/** A profile contains a reference, not image markup, credentials or a remote URL. */
export function userAvatar(raw: unknown) {
  const url = gatewayUrl(raw);
  return url && url.pathname !== '/' ? url.href : defaultAvatar;
}

export function setRuntimeFavicon(href: string) {
  const existing = document.querySelector<HTMLLinkElement>(
    'link[rel="icon"],link[rel="shortcut icon"]',
  );
  const link = existing ?? document.createElement('link');
  link.rel = 'icon';
  link.href = href;
  if (!existing) document.head.append(link);
}

/** The public gateway contract uses fixed paths. Metadata never chooses a host. */
export async function fetchBrandingPublic() {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('/branding.json', {
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`branding.json HTTP ${response.status}`);
    const data = await response.json();
    if (!data || typeof data.title !== 'string')
      throw new TypeError('Invalid gateway branding');
    return {
      title: data.title as string,
      updatedAt:
        typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
      faviconUrl:
        data.faviconUrl === '/branding/favicon.ico'
          ? '/branding/favicon.ico'
          : undefined,
      logoUrl: data.logoUrl === '/branding/logo' ? '/branding/logo' : undefined,
    };
  } finally {
    window.clearTimeout(timer);
  }
}
