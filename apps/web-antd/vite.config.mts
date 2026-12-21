import type { UserConfigExport } from 'vite';

import { defineConfig } from '@vben/vite-config';

import { gatewayConditions, gatewayIcons } from './build/icons';

const config: UserConfigExport = defineConfig(async (): Promise<any> => {
  return {
    application: {
      // Vite emits the theme bootstrap into the entry chunk, without inline JS.
      injectAppLoading: 'module',
      pwaOptions: {
        manifest: {
          name: 'NG Gateway',
          short_name: 'NG Gateway',
          icons: [
            { src: '/static/logo.png', sizes: '1024x1024', type: 'image/png' },
          ],
        },
        // No precached index. Navigations must use the active gateway tree.
        workbox: {
          globPatterns: [],
          navigateFallback: null,
          runtimeCaching: [],
        },
      },
    },
    vite: {
      // This product boundary cannot be overridden by persisted preferences.
      define: { 'import.meta.env.NG_GATEWAY': 'true' },
      plugins: [gatewayIcons()],
      resolve: { conditions: gatewayConditions },
      server: {
        proxy: {
          '/branding': {
            changeOrigin: true,
            target: 'http://localhost:5678',
          },
          '/favicon.ico': {
            changeOrigin: true,
            target: 'http://localhost:5678',
          },
          '/api': {
            changeOrigin: true,
            rewrite: (path: string) => path.replace(/^\/api/, ''),
            // mock代理目标地址
            target: 'http://localhost:5678/api',
            ws: true,
          },
        },
      },
    },
  };
}) as unknown as UserConfigExport;

export default config;
