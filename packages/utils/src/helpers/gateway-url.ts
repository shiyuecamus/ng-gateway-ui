/** Interpret references with the browser's URL rules, never with a host prefix check. */
export function gatewayUrl(raw: unknown, origin = window.location.origin) {
  if (typeof raw !== 'string') return undefined;
  const value = raw.trim();
  if (!value || value.startsWith('//') || value.includes('\\'))
    return undefined;
  try {
    const url = new URL(value, origin);
    if (
      url.origin === origin &&
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password &&
      !url.pathname.startsWith('//')
    )
      return url;
  } catch {
    return undefined;
  }
  return undefined;
}

/** A reverse proxy may change the API prefix, but not the console authority. */
export function gatewayApiRoot(raw: unknown) {
  const api = gatewayUrl(raw);
  if (
    !api ||
    api.search ||
    api.hash ||
    api.pathname === '/' ||
    (typeof raw === 'string' && !/^(?:\/|https?:\/\/)/i.test(raw))
  ) {
    throw new TypeError('Invalid gateway API root');
  }
  return api.pathname.replace(/\/+$/, '');
}

/** Check the composed URL before any session credentials leave the client. */
export function requireGatewayEndpoint(root: string, target: string) {
  const url = gatewayUrl(target);
  if (!url || (url.pathname !== root && !url.pathname.startsWith(`${root}/`))) {
    throw new TypeError('Request outside the gateway API');
  }
}
