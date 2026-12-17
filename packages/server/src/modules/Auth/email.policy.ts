import { domainToASCII } from 'node:url';
import { isDisposableEmailDomain } from 'disposable-email-domains-js';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from './Auth.constants';

/** Checks the normalized domain of a single mailbox against the disposable inbox list. */
export function isDisposableAccountEmail(email: string): boolean {
  // A quoted local part can itself contain an @ sign.
  const domain = email.slice(email.lastIndexOf('@') + 1).trim();
  return isDisposableEmailDomain(domainToASCII(domain).replace(/\.$/, ''));
}

/** Rejects public and temporary inboxes before creating an account or invitation. */
export function assertAccountEmailAllowed(email: string): void {
  if (isDisposableAccountEmail(email)) {
    throw new ServiceError(
      ERRORS.DISPOSABLE_EMAIL_NOT_ALLOWED,
      'Public and temporary inboxes are not allowed. Use a different email address.',
    );
  }
}
