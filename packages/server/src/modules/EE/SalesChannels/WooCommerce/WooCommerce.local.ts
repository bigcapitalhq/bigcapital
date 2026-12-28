import type { ConfigService } from '@nestjs/config';
import {
  signWooCommerceRequest,
  type WooCommerceMethod,
} from './WooCommerce.sign';
import { DeploymentMode } from '@/utils/deployment';
import type { WooCommerceCredentials } from './WooCommerce.types';

type Parameters = Record<string, string | number>;

export const developmentRelay = 'https://bc-woo-callback.test';
const defaultStores = ['http://localhost:5050', 'http://wordpress'];
const loopbackHosts = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Recognizes the server's dev script when Nest watch runs without an explicit NODE_ENV.
 */
function isSelfHostedDevelopment(config?: ConfigService) {
  const mode = config
    ? config.get('DEPLOYMENT_MODE')
    : process.env.DEPLOYMENT_MODE;
  const env = config ? config.get('NODE_ENV') : process.env.NODE_ENV;
  const watch =
    process.env.npm_package_name === '@bigcapital/server' &&
    process.env.npm_lifecycle_event === 'dev';
  return (
    (mode === DeploymentMode.SelfHosted || mode === undefined) &&
    (env === 'development' || (!env && watch))
  );
}

/**
 * Restricts automatic development settings to the loopback webapp, including the stock example configuration.
 */
export function localWebapp(config?: ConfigService) {
  if (!isSelfHostedDevelopment(config)) return;
  const value = config ? config.get<string>('BASE_URL') : process.env.BASE_URL;
  const base =
    !value || value === 'http://example.com' ? 'http://localhost:4000' : value;
  if (!URL.canParse(base) || /[?#\\\s]/.test(base)) return;
  const url = new URL(base);
  if (
    url.protocol === 'http:' &&
    loopbackHosts.includes(url.hostname) &&
    !url.username &&
    !url.password
  )
    return url;
}

/**
 * Keeps the tab's verifier on the same local hostname when Vite is opened via a loopback alias.
 */
export function localReturnBase(base: URL, origin?: string) {
  if (!origin || !URL.canParse(origin)) return base;
  const browser = new URL(origin);
  if (
    browser.origin === origin &&
    loopbackHosts.includes(browser.hostname) &&
    browser.protocol === base.protocol &&
    browser.port === base.port
  )
    base.hostname = browser.hostname;
  return base;
}

/**
 * Limits the loopback transport to the development defaults or an explicit list of single-label origins.
 */
export function localStoreOrigins(): string[] {
  if (!isSelfHostedDevelopment()) return [];
  const configured = process.env.WOOCOMMERCE_LOCAL_STORE_URLS?.trim();
  if (!configured) return localWebapp() ? defaultStores : [];
  const origins: string[] = [];
  for (const entry of configured.split(',')) {
    const value = entry.trim().toLowerCase().replace(/\/$/, '');
    if (!/^http:\/\/[a-z0-9-]+(?::[1-9]\d{0,4})?$/.test(value)) continue;
    if (!URL.canParse(value)) continue;
    const url = new URL(value);
    // URL parsing expands alternative numeric IP literals to dotted addresses.
    if (!url.hostname.includes('.')) origins.push(url.origin);
  }
  return origins;
}

/**
 * Uses WordPress's plain permalink route and pins the HTTP socket to IPv4 loopback.
 */
export function localStoreRequest(
  origin: string,
  resource: string,
  query: Parameters,
  credentials: WooCommerceCredentials,
  method: WooCommerceMethod,
) {
  const endpoint = new URL('/index.php', origin);
  const params = { ...query, rest_route: '/wc/v3/' + resource };
  const headers = {
    Host: endpoint.host,
    Authorization: signWooCommerceRequest(
      endpoint.href,
      params,
      credentials,
      method,
    ),
  };
  endpoint.hostname = '127.0.0.1';
  return { url: endpoint.href, params, headers };
}
