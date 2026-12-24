import { registerAs } from '@nestjs/config';

export default registerAs('twoFactor', () => ({
  /**
   * Key used to encrypt the TOTP secrets at rest (any long random string,
   * e.g. `openssl rand -base64 32`). When empty, a key derived from
   * APP_JWT_SECRET is used instead.
   */
  encryptionKey: process.env.TWO_FACTOR_ENCRYPTION_KEY || '',

  /**
   * Issuer name shown in authenticator apps.
   */
  issuer: process.env.TWO_FACTOR_ISSUER || 'Bigcapital',

  /**
   * WebAuthn Relying Party ID (domain without protocol or port).
   * When empty, derived from BASE_URL.
   */
  webauthnRpId: process.env.WEBAUTHN_RP_ID || '',

  /**
   * WebAuthn Relying Party display name shown in passkey prompts.
   */
  webauthnRpName:
    process.env.WEBAUTHN_RP_NAME ||
    process.env.TWO_FACTOR_ISSUER ||
    'Bigcapital',

  /**
   * Comma-separated list of allowed WebAuthn origins (e.g. https://app.example.com).
   * When empty, derived from BASE_URL.
   */
  webauthnOrigin: process.env.WEBAUTHN_ORIGIN || '',
}));
