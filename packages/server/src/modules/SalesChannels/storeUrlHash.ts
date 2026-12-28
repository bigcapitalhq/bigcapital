import { createHash } from 'node:crypto';

/**
 * Indexes a canonical store address without truncating long or case-sensitive paths.
 */
export function storeUrlHash(address: string): string {
  const url = new URL(address);
  const canonical = url.origin + url.pathname.replace(/\/+$/, '');
  return createHash('sha256').update(canonical).digest('hex');
}
