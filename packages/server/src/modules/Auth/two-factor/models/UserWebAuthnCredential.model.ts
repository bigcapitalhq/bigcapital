import { SystemModel } from '@/modules/System/models/SystemModel';

/**
 * One registered WebAuthn credential (hardware security key or synced passkey)
 * belonging to a system user.
 */
export class UserWebAuthnCredential extends SystemModel {
  readonly id!: number;
  readonly userId!: number;
  readonly name!: string;
  readonly credentialId!: string;
  readonly publicKey!: string;
  readonly counter!: number;
  readonly transports?: string | null;
  readonly deviceType?: string | null;
  readonly backedUp!: boolean;
  readonly lastUsedAt?: Date | null;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  static get tableName() {
    return 'users_webauthn_credentials';
  }

  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }
}
