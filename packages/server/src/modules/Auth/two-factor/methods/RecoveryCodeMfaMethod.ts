import { Injectable } from '@nestjs/common';
import { TwoFactorService } from '../TwoFactor.service';
import { WebAuthnService } from '../WebAuthn.service';
import type { MfaCredential, MfaMethodProvider } from './MfaMethod.types';

/**
 * Recovery codes are a fallback of the strong methods, not an independent
 * enrollment: they are offered only while a primary method (TOTP or WebAuthn)
 * is enrolled and unused codes remain.
 */
@Injectable()
export class RecoveryCodeMfaMethod implements MfaMethodProvider {
  readonly id = 'recovery_code' as const;
  readonly kind = 'recovery_code' as const;

  constructor(
    private readonly twoFactorService: TwoFactorService,
    private readonly webAuthnService: WebAuthnService,
  ) {}

  async isEnrolled(userId: number): Promise<boolean> {
    const hasPrimary =
      (await this.twoFactorService.isEnabled(userId)) ||
      (await this.webAuthnService.hasCredentials(userId));

    if (!hasPrimary) {
      return false;
    }
    return this.twoFactorService.hasRecoveryCodes(userId);
  }

  verify(userId: number, credential: MfaCredential): Promise<boolean> {
    return this.twoFactorService.consumeRecoveryCode(
      userId,
      credential.recoveryCode,
    );
  }
}
