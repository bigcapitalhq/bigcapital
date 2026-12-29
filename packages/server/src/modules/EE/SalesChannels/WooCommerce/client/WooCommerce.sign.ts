import { createHmac, randomBytes } from 'node:crypto';
import type { WooCommerceCredentials } from '../types/WooCommerce.types';

type Parameters = Record<string, string | number>;
export type WooCommerceMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

/**
 * Applies OAuth's RFC 3986 encoding to each parameter and the full signature base string.
 */
function encode(value: string | number): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    /**
     * Escape the remaining reserved characters left by encodeURIComponent.
     */
    (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase(),
  );
}

/**
 * Signs the verb and query using WooCommerce OAuth 1.0a, which excludes JSON request bodies.
 */
export function signWooCommerceRequest(
  endpoint: string,
  params: Parameters,
  credentials: WooCommerceCredentials,
  method: WooCommerceMethod,
): string {
  const oauth = {
    oauth_consumer_key: credentials.consumerKey,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA256',
    oauth_timestamp: Math.floor(Date.now() / 1000),
  };
  const fields = { ...params, ...oauth };
  const pairs: string[] = [];
  for (const key of Object.keys(fields).sort()) {
    pairs.push(encode(key) + '=' + encode(fields[key]));
  }
  const base = method + '&' + encode(endpoint) + '&' + encode(pairs.join('&'));
  const signature = createHmac('sha256', credentials.consumerSecret + '&')
    .update(base)
    .digest('base64');
  const header: string[] = [];
  for (const [key, value] of Object.entries({
    ...oauth,
    oauth_signature: signature,
  })) {
    header.push(key + '="' + encode(value) + '"');
  }
  return 'OAuth ' + header.join(', ');
}
