import { Injectable } from '@nestjs/common';
import { TwoFactorChallengeInvalidException } from '../TwoFactor.exceptions';
import { WebAuthnService } from '../WebAuthn.service';
import type {
  MfaCredential,
  MfaMethodProvider,
  MfaSetupStartResult,
} from './MfaMethod.types';

/**
 * WebAuthn (hardware security key or passkey) MFA provider.
 */
@Injectable()
export class WebAuthnMfaMethod implements MfaMethodProvider {
  readonly id = 'webauthn' as const;
  readonly kind = 'webauthn' as const;

  constructor(private readonly webAuthnService: WebAuthnService) {}

  isEnrolled(userId: number): Promise<boolean> {
    return this.webAuthnService.hasCredentials(userId);
  }

  prepare(
    userId: number,
    challengeToken: string,
  ): Promise<Record<string, unknown>> {
    return this.webAuthnService.prepareMfaVerification(userId, challengeToken);
  }

  verify(
    userId: number,
    credential: MfaCredential,
    challengeToken?: string,
  ): Promise<boolean> {
    return this.webAuthnService.verifyMfaAssertion(
      userId,
      challengeToken ?? credential.challengeToken ?? '',
      credential.credentialJson ?? '',
    );
  }

  async startSetup(
    userId: number,
    challengeToken?: string,
  ): Promise<MfaSetupStartResult> {
    const { optionsJson } = await this.webAuthnService.startRegistration(
      userId,
      {
        purpose: 'mfa_setup',
        boundChallengeToken: challengeToken,
      },
    );
    return { method: this.id, optionsJson };
  }

  async confirmSetup(
    userId: number,
    _code: string,
    credential?: MfaCredential,
  ): Promise<string[] | null> {
    if (!credential?.challengeToken || !credential?.credentialJson) {
      return null;
    }
    try {
      const { recoveryCodes } = await this.webAuthnService.confirmRegistration(
        userId,
        credential.challengeToken,
        credential.credentialJson,
        credential.name || 'Security key',
        'mfa_setup',
      );
      return recoveryCodes ?? [];
    } catch (error) {
      if (error instanceof TwoFactorChallengeInvalidException) {
        throw error;
      }
      return null;
    }
  }
}
