import { SystemModel } from '@/modules/System/models/SystemModel';

export type WebAuthnChallengePurpose =
  | 'register'
  | 'register_initial'
  | 'register_reauth'
  | 'google_reauth_pending'
  | 'google_reauth'
  | 'mfa_verify'
  | 'mfa_setup'
  | 'passkey_signin'
  | 'recovery_regen'
  | 'delete_cred';

/**
 * Short-lived, single-use WebAuthn challenge bound to a registration, MFA
 * verification/setup, or discoverable passkey sign-in flow.
 */
export class WebAuthnChallenge extends SystemModel {
  readonly id!: number;
  readonly tokenHash!: string;
  readonly userId?: number | null;
  readonly purpose!: WebAuthnChallengePurpose;
  readonly challenge!: string;
  readonly rememberMe!: boolean;
  readonly expiresAt!: Date;
  readonly consumedAt?: Date | null;
  readonly createdAt!: Date;

  static get tableName() {
    return 'auth_webauthn_challenges';
  }

  get timestamps() {
    return ['createdAt'];
  }
}
