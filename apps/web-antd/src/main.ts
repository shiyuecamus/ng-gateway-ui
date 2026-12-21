import { initPreferences, updatePreferences } from '@vben/preferences';
import { unmountGlobalLoading } from '@vben/utils';

import en from './locales/langs/en-US/startup.json';
import zh from './locales/langs/zh-CN/startup.json';
import { overridesPreferences } from './preferences';
import {
  defaultAvatar,
  fallbackLogo,
  fetchBrandingPublic,
  setRuntimeFavicon,
} from './shared/branding';

async function initApplication() {
  const env = import.meta.env.PROD ? 'prod' : 'dev';
  const namespace = `${import.meta.env.VITE_APP_NAMESPACE}-${import.meta.env.VITE_APP_VERSION}-${env}`;
  const branding = await fetchBrandingPublic().catch((error: unknown) => {
    console.warn('Using bundled gateway branding', error);
    return null;
  });
  const timestamp = branding?.updatedAt ? Date.parse(branding.updatedAt) : 0;
  const version = timestamp > 0 ? timestamp : Date.now();
  const name = branding?.title || import.meta.env.VITE_APP_TITLE;
  document.title = name;
  if (branding?.faviconUrl)
    setRuntimeFavicon(`${branding.faviconUrl}?v=${version}`);

  // Initial values also govern "restore defaults". Reassert only owned fields
  // after merging older installations' cached preferences, before any render.
  const owned = {
    app: { accessMode: 'backend' as const, defaultAvatar, name },
    copyright: { companySiteLink: '', icpLink: '' },
    logo: {
      source: branding?.logoUrl
        ? `${branding.logoUrl}?v=${version}`
        : fallbackLogo,
      sourceDark: '',
    },
    widget: { notification: false },
  };
  await initPreferences({
    namespace,
    overrides: {
      ...overridesPreferences,
      ...owned,
      app: { ...overridesPreferences.app, ...owned.app },
      logo: { ...overridesPreferences.logo, ...owned.logo },
    },
  });
  updatePreferences(owned);
  const { bootstrap } = await import('./bootstrap');
  await bootstrap(namespace);
  unmountGlobalLoading();
}

initApplication().catch((error: unknown) => {
  unmountGlobalLoading();
  console.error('Gateway startup failed', error);
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = navigator.language.startsWith('zh')
    ? zh.startupFailed
    : en.startupFailed;
  document.querySelector('#app')?.replaceChildren(message);
});
