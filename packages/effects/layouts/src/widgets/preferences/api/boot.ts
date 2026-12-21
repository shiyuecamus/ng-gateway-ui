import type { InternalAxiosRequestConfig } from '@vben/request';

import { useAppConfig } from '@vben/hooks';
import { preferences } from '@vben/preferences';
import { defaultResponseInterceptor, RequestClient } from '@vben/request';
import { useAccessStore } from '@vben/stores';
import { requireGatewayEndpoint } from '@vben/utils';

/**
 * Use the installed Gateway Boot API for preference widgets.
 *
 * # Why this exists
 * Preferences blocks should not use ad-hoc `fetch` calls:
 * - Use the same authentication, locale, and contract headers for both response bodies
 * - Ensure consistent error handling (WebResponse.code)
 * - Ensure timeouts to avoid "infinite pending" requests
 *
 * Note: for streaming/binary downloads we keep a dedicated `fetch` path because
 * we need the native `Response.body` stream for `pipeTo(...)`.
 */
export function useBootApi() {
  const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
  const accessStore = useAccessStore();

  function requestHeaders() {
    const token = accessStore.accessToken;
    return {
      Authorization: token ? `Bearer ${token}` : '',
      'Accept-Language': preferences.app.locale,
      'X-Gateway-Contract': 'boot',
    };
  }

  const client = new RequestClient({
    baseURL: apiURL,
    responseReturn: 'data',
    // Avoid “infinite pending” requests that can exhaust browser connection pool.
    timeout: 15_000,
  });

  client.addRequestInterceptor({
    fulfilled: async (config: InternalAxiosRequestConfig) => {
      config.headers = config.headers ?? {};
      Object.assign(config.headers, requestHeaders());
      return config;
    },
  });

  client.addResponseInterceptor(
    defaultResponseInterceptor({
      codeField: 'code',
      dataField: 'data',
      successCode: 0,
    }),
  );

  async function request<T>(
    method: string,
    path: string,
    body?: any,
  ): Promise<T> {
    return await client.request<T>(path, {
      method,
      ...(body === undefined ? {} : { data: body }),
    });
  }

  /**
   * Request a binary (or streaming) response. Used by log ZIP download.
   *
   * Note: server may return JSON error body even with non-2xx status.
   */
  async function requestRaw(
    method: string,
    path: string,
    body?: any,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutMs = 5 * 60_000;
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const target = `${apiURL}${path}`;
      if (import.meta.env.NG_GATEWAY) requireGatewayEndpoint(apiURL, target);
      return await fetch(target, {
        ...(import.meta.env.NG_GATEWAY
          ? ({ mode: 'same-origin', redirect: 'error' } as const)
          : {}),
        method,
        signal: controller.signal,
        headers: {
          ...requestHeaders(),
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } finally {
      window.clearTimeout(timer);
    }
  }

  return { request, requestRaw };
}
