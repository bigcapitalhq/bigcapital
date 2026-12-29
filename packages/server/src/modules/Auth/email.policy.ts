import { domainToASCII } from 'node:url';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isDisposableEmailDomain } from 'disposable-email-domains-js';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from './Auth.constants';

@Injectable()
export class AccountEmailPolicy {
  /**
   * Uses the server's authentication settings for signups and invitations.
   */
  constructor(private readonly config: ConfigService) {}

  /**
   * Checks the normalized domain only when disposable inbox blocking is enabled.
   */
  isBlocked(email: string): boolean {
    if (!this.config.get<boolean>('auth.blockDisposableEmails')) {
      return false;
    }
    // A quoted local part can itself contain an @ sign.
    const domain = email.slice(email.lastIndexOf('@') + 1).trim();
    return isDisposableEmailDomain(domainToASCII(domain).replace(/\.$/, ''));
  }

  /**
   * Rejects blocked inboxes before creating an account or invitation.
   */
  assertAllowed(email: string): void {
    if (this.isBlocked(email)) {
      throw new ServiceError(
        ERRORS.DISPOSABLE_EMAIL_NOT_ALLOWED,
        'Public and temporary inboxes are not allowed. Use a different email address.',
      );
    }
  }
}
