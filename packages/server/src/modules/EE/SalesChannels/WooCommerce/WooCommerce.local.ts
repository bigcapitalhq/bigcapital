import { signWooCommerceRequest } from './WooCommerce.sign';
import { DeploymentMode } from '@/utils/deployment';
import type { WooCommerceCredentials } from './WooCommerce.types';

type Parameters = Record<string, string | number>;

/** Only explicitly configured single-label HTTP origins can use the development transport. */
export function localStoreOrigins(): string[] {
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.DEPLOYMENT_MODE !== DeploymentMode.SelfHosted
  ) {
    return [];
  }
  const origins: string[] = [];
  for (const entry of (process.env.WOOCOMMERCE_LOCAL_STORE_URLS || '').split(
    ',',
  )) {
    const value = entry.trim().toLowerCase().replace(/\/$/, '');
    if (!/^http:\/\/[a-z0-9-]+(?::[1-9]\d{0,4})?$/.test(value)) continue;
    if (!URL.canParse(value)) continue;
    const url = new URL(value);
    // URL parsing expands alternative numeric IP literals to dotted addresses.
    if (!url.hostname.includes('.')) origins.push(url.origin);
  }
  return origins;
}

/** Uses WordPress's plain permalink route and pins the HTTP socket to IPv4 loopback. */
export function localStoreRequest(
  origin: string,
  resource: string,
  query: Parameters,
  credentials: WooCommerceCredentials,
) {
  const endpoint = new URL('/index.php', origin);
  const params = { ...query, rest_route: '/wc/v3/' + resource };
  const headers = {
    Host: endpoint.host,
    Authorization: signWooCommerceRequest(endpoint.href, params, credentials),
  };
  endpoint.hostname = '127.0.0.1';
  return { url: endpoint.href, params, headers };
}
