import { createHash } from 'node:crypto';

/**
 * Keeps the opaque delivery route out of Redis keys during setup.
 */
export function pingKey(route: string) {
  return (
    'sales-channels:woocommerce:ping:' +
    createHash('sha256').update(route).digest('hex')
  );
}
