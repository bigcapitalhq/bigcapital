import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';

/**
 * Keeps browser verifiers and opaque callback IDs out of Redis keys and values.
 */
export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Avoids disclosing whether a callback, verifier or workspace matched a pending flow.
 */
export function invalidApproval() {
  return new BadRequestException(
    'WooCommerce authorization is invalid or expired. Start again from Sales Channels.',
  );
}

/**
 * Restricts the integration to fixed deployment URLs without credentials or tracking parameters.
 */
export function configuredUrl(value: string | undefined) {
  if (!value || /[?#\\\s]/.test(value) || !URL.canParse(value)) return;
  const url = new URL(value);
  if (!url.username && !url.password && url.hostname) return url;
}
