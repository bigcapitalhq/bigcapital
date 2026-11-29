import * as crypto from 'crypto';
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS as AUTH_ERRORS } from '../Auth.constants';
import { UserWebAuthnCredential } from './models/UserWebAuthnCredential.model';
import {
  WebAuthnChallenge,
  type WebAuthnChallengePurpose,
} from './models/WebAuthnChallenge.model';
import { TwoFactorService } from './TwoFactor.service';
import { TwoFactorPolicyService } from './TwoFactorPolicy.service';
import {
  TWO_FACTOR_ERRORS,
  WEBAUTHN_CHALLENGE_TTL_SECONDS,
} from './TwoFactor.constants';
import { TwoFactorChallengeInvalidException } from './TwoFactor.exceptions';

export interface WebAuthnCredentialView {
  id: number;
  name: string;
  deviceType: string | null;
  backedUp: boolean;
  transports: string[];
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface WebAuthnRpConfig {
  rpID: string;
  rpName: string;
  expectedOrigin: string | string[];
}

export interface PasskeySigninResult {
  user: SystemUser;
  rememberMe: boolean;
}

const VALID_TRANSPORTS = new Set<string>([
  'ble',
  'cable',
  'hybrid',
  'internal',
  'nfc',
  'smart-card',
  'usb',
]);

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function randomToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function parseTransports(raw?: string | null): AuthenticatorTransport[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is AuthenticatorTransport =>
        typeof t === 'string' && VALID_TRANSPORTS.has(t),
    );
  } catch {
    return [];
  }
}

function parseJsonPayload<T>(raw: string): T | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

function toView(row: UserWebAuthnCredential): WebAuthnCredentialView {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.deviceType ?? null,
    backedUp: Boolean(row.backedUp),
    transports: parseTransports(row.transports),
    lastUsedAt: row.lastUsedAt ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * WebAuthn (hardware security keys and passkeys): credential registration,
 * MFA verification/setup, and passwordless discoverable passkey sign-in.
 */
@Injectable()
export class WebAuthnService {
  private readonly logger = new Logger(WebAuthnService.name);

  constructor(
    @Inject(UserWebAuthnCredential.name)
    private readonly credentialModel: typeof UserWebAuthnCredential,

    @Inject(WebAuthnChallenge.name)
    private readonly challengeModel: typeof WebAuthnChallenge,

    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    private readonly twoFactorService: TwoFactorService,
    private readonly policyService: TwoFactorPolicyService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Resolves WebAuthn RP ID, RP display name, and expected origin(s) from
   * explicit env vars, falling back to BASE_URL (or localhost in dev).
   */
  public resolveRpConfig(): WebAuthnRpConfig {
    const rpName =
      this.configService.get<string>('twoFactor.webauthnRpName') ||
      this.configService.get<string>('twoFactor.issuer') ||
      'Bigcapital';
    const configuredRpId = (
      this.configService.get<string>('twoFactor.webauthnRpId') || ''
    ).trim();
    const configuredOrigins = (
      this.configService.get<string>('twoFactor.webauthnOrigin') || ''
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const baseUrl = (
      this.configService.get<string>('app.baseUrl') || ''
    ).trim();

    let derivedRpId = 'localhost';
    let derivedOrigin = 'http://localhost:4000';

    if (baseUrl) {
      try {
        const parsed = new URL(baseUrl);
        derivedRpId = parsed.hostname;
        derivedOrigin = parsed.origin;
      } catch {
        this.logger.warn(`Invalid BASE_URL for WebAuthn config: ${baseUrl}`);
      }
    }

    const rpID = configuredRpId || derivedRpId;
    const expectedOrigin =
      configuredOrigins.length > 1
        ? configuredOrigins
        : configuredOrigins[0] || derivedOrigin;

    return { rpID, rpName, expectedOrigin };
  }

  /**
   * Whether the user has at least one registered security key or passkey.
   */
  public async hasCredentials(userId: number): Promise<boolean> {
    const row = await this.credentialModel
      .query()
      .where('userId', userId)
      .select('id')
      .first();
    return Boolean(row);
  }

  /**
   * Whether the user has a local password configured (false for OAuth-only
   * accounts such as Google sign-in).
   */
  public async userHasPassword(userId: number): Promise<boolean> {
    const user = await this.systemUserModel.query().findById(userId);
    return Boolean(user?.password);
  }

  /**
   * Lists registered security keys and passkeys for the user (no public keys).
   */
  public async listCredentials(
    userId: number,
  ): Promise<WebAuthnCredentialView[]> {
    const rows = await this.credentialModel
      .query()
      .where('userId', userId)
      .orderBy('createdAt', 'desc');
    return rows.map(toView);
  }

  /**
   * Starts WebAuthn reauthentication with an already-registered security key
   * or passkey before enrolling an additional credential in Settings.
   */
  public async startRegisterReauth(
    userId: number,
  ): Promise<{ challengeToken: string; optionsJson: string }> {
    const existing = await this.credentialModel.query().where('userId', userId);
    if (existing.length === 0) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.NOT_ENABLED,
        'No security keys or passkeys are registered for this account.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const user = await this.systemUserModel.query().findById(userId);
    const { rpID } = this.resolveRpConfig();
    const authOptions = await generateAuthenticationOptions({
      rpID,
      userVerification: user?.password ? 'preferred' : 'required',
      allowCredentials: existing.map((cred) => ({
        id: cred.credentialId,
        transports: parseTransports(cred.transports),
      })),
    });

    const challengeToken = randomToken();
    await this.storeChallenge({
      tokenKey: this.tokenKey('register_reauth', challengeToken),
      userId,
      purpose: 'register_reauth',
      challenge: authOptions.challenge,
    });

    return {
      challengeToken,
      optionsJson: JSON.stringify(authOptions),
    };
  }

  /**
   * Verifies a single-use step-up assertion issued by `startRegisterReauth`
   * against one of the user's already-registered WebAuthn credentials.
   * Requires user verification (biometric/PIN) on passwordless accounts.
   */
  public async verifyStepUpAssertion(
    userId: number,
    challengeToken: string,
    credentialJson: string,
    prefetched?: {
      existing?: UserWebAuthnCredential[];
      requiresPassword?: boolean;
    },
  ): Promise<void> {
    const existing =
      prefetched?.existing ??
      (await this.credentialModel.query().where('userId', userId));
    const requiresPassword =
      prefetched?.requiresPassword ?? (await this.userHasPassword(userId));

    const reauthRow = await this.consumeChallenge(
      this.tokenKey('register_reauth', challengeToken),
      'register_reauth',
      userId,
    );
    if (!reauthRow) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
        'The security key challenge has expired. Try again.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }
    const response =
      parseJsonPayload<AuthenticationResponseJSON>(credentialJson);
    const verifierCred = response?.id
      ? existing.find((c) => c.credentialId === response.id)
      : undefined;
    if (!verifierCred || !response) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the security key or passkey.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }
    const valid = await this.verifyAssertionAgainstStored(
      verifierCred,
      response,
      reauthRow.challenge,
      !requiresPassword,
    );
    if (!valid) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the security key or passkey.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Starts credential registration for a signed-in user (Settings) or during
   * org-enforced MFA setup (when `boundChallengeToken` is passed).
   *
   * Settings registrations (`purpose === 'register'`) require step-up
   * reauthentication before issuing a challenge:
   *  - current password whenever the account has a password, AND
   *  - an existing factor (WebAuthn assertion via `/register/reauth/start` or
   *    TOTP code) whenever any MFA method is already enrolled.
   */
  public async startRegistration(
    userId: number,
    options?: {
      purpose?: 'register' | 'mfa_setup';
      boundChallengeToken?: string;
      reauth?: {
        password?: string;
        code?: string;
        recoveryCode?: string;
        reauthChallengeToken?: string;
        reauthCredentialJson?: string;
      };
    },
  ): Promise<{ challengeToken: string; optionsJson: string }> {
    const user = await this.systemUserModel.query().findById(userId);
    if (!user) {
      throw new TwoFactorChallengeInvalidException();
    }

    const existing = await this.credentialModel.query().where('userId', userId);
    const totpEnabled = await this.twoFactorService.isEnabled(userId);
    const hasExistingMfa = existing.length > 0 || totpEnabled;
    const purpose = options?.purpose ?? 'register';

    if (purpose === 'mfa_setup') {
      if (hasExistingMfa) {
        throw new TwoFactorChallengeInvalidException();
      }
    } else {
      const reauth = options?.reauth;
      const requiresPassword = Boolean(user.password);
      if (requiresPassword) {
        const passwordValid =
          !!reauth?.password && (await user.checkPassword(reauth.password));
        if (!passwordValid) {
          throw new ServiceError(
            TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
            'The password is not correct.',
            null,
            HttpStatus.BAD_REQUEST,
          );
        }
      }

      if (hasExistingMfa) {
        if (reauth?.reauthChallengeToken && reauth?.reauthCredentialJson) {
          await this.verifyStepUpAssertion(
            userId,
            reauth.reauthChallengeToken,
            reauth.reauthCredentialJson,
            { existing, requiresPassword },
          );
        } else if (totpEnabled && reauth?.code) {
          const valid = await this.twoFactorService.verifySecondFactor(userId, {
            code: reauth.code,
          });
          if (!valid) {
            throw new ServiceError(
              TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
              'The authentication code is not correct.',
              null,
              HttpStatus.BAD_REQUEST,
            );
          }
        } else if (reauth?.recoveryCode) {
          const valid = await this.twoFactorService.consumeRecoveryCode(
            userId,
            reauth.recoveryCode,
          );
          if (!valid) {
            throw new ServiceError(
              TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
              'The recovery code is not correct.',
              null,
              HttpStatus.BAD_REQUEST,
            );
          }
        } else {
          throw new ServiceError(
            TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
            'Confirm with your existing two-factor method before adding another key.',
            null,
            HttpStatus.BAD_REQUEST,
          );
        }
      }
    }

    const { rpID, rpName } = this.resolveRpConfig();

    const displayName =
      [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
      user.email;

    const regOptions = await generateRegistrationOptions({
      rpName,
      rpID,
      userID: new Uint8Array(Buffer.from(String(user.id), 'utf8')),
      userName: user.email,
      userDisplayName: displayName,
      attestationType: 'none',
      excludeCredentials: existing.map((cred) => ({
        id: cred.credentialId,
        transports: parseTransports(cred.transports),
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    const storedPurpose: WebAuthnChallengePurpose =
      purpose === 'mfa_setup'
        ? 'mfa_setup'
        : hasExistingMfa
          ? 'register'
          : 'register_initial';
    const challengeToken = options?.boundChallengeToken ?? randomToken();
    await this.storeChallenge({
      tokenKey: this.tokenKey(storedPurpose, challengeToken),
      userId,
      purpose: storedPurpose,
      challenge: regOptions.challenge,
    });

    return {
      challengeToken,
      optionsJson: JSON.stringify(regOptions),
    };
  }

  /**
   * Verifies and persists a new WebAuthn credential. If the user had no unused
   * recovery codes yet, generates and returns them once.
   */
  public async confirmRegistration(
    userId: number,
    challengeToken: string,
    credentialJson: string,
    name: string,
    purpose: 'register' | 'mfa_setup' = 'register',
  ): Promise<{ credential: WebAuthnCredentialView; recoveryCodes?: string[] }> {
    if (
      purpose === 'mfa_setup' &&
      ((await this.hasCredentials(userId)) ||
        (await this.twoFactorService.isEnabled(userId)))
    ) {
      throw new TwoFactorChallengeInvalidException();
    }

    let challengeRow = await this.consumeChallenge(
      this.tokenKey(purpose, challengeToken),
      purpose,
      userId,
    );
    if (!challengeRow && purpose === 'register') {
      challengeRow = await this.consumeChallenge(
        this.tokenKey('register_initial', challengeToken),
        'register_initial',
        userId,
      );
    }
    if (!challengeRow) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
        'The registration challenge has expired. Try again.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const isInitialEnrollment =
      challengeRow.purpose === 'mfa_setup' ||
      challengeRow.purpose === 'register_initial';
    if (
      isInitialEnrollment &&
      ((await this.hasCredentials(userId)) ||
        (await this.twoFactorService.isEnabled(userId)))
    ) {
      if (challengeRow.purpose === 'mfa_setup') {
        throw new TwoFactorChallengeInvalidException();
      }
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
        'The registration challenge has expired. Try again.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const response = parseJsonPayload<RegistrationResponseJSON>(credentialJson);
    if (!response) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Invalid security key or passkey response.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const { rpID, expectedOrigin } = this.resolveRpConfig();
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challengeRow.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });
    } catch (error) {
      this.logger.warn(
        `WebAuthn registration failed for user ${userId}: ${error?.message}`,
      );
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the security key or passkey.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the security key or passkey.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;

    const cleanName = (name || '').trim() || 'Security key';
    const transports =
      credential.transports && credential.transports.length > 0
        ? JSON.stringify(credential.transports)
        : null;

    const inserted = await this.credentialModel.transaction(async (trx) => {
      if (isInitialEnrollment) {
        await this.systemUserModel
          .query(trx)
          .where('id', userId)
          .forUpdate()
          .first();
        const currentCreds = await this.credentialModel
          .query(trx)
          .where('userId', userId)
          .forUpdate();
        const totpNowEnabled = await this.twoFactorService.isEnabled(
          userId,
          trx,
        );
        if (currentCreds.length > 0 || totpNowEnabled) {
          if (challengeRow.purpose === 'mfa_setup') {
            throw new TwoFactorChallengeInvalidException();
          }
          throw new ServiceError(
            TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
            'The registration challenge has expired. Try again.',
            null,
            HttpStatus.BAD_REQUEST,
          );
        }
      }

      return this.credentialModel.query(trx).insertAndFetch({
        userId,
        name: cleanName.slice(0, 100),
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports,
        deviceType: credentialDeviceType ?? null,
        backedUp: Boolean(credentialBackedUp),
      });
    });

    const recoveryCodes =
      await this.twoFactorService.ensureRecoveryCodes(userId);

    return {
      credential: toView(inserted),
      ...(recoveryCodes ? { recoveryCodes } : {}),
    };
  }

  /**
   * Renames one of the user's registered credentials.
   */
  public async renameCredential(
    userId: number,
    credentialRecordId: number,
    name: string,
  ): Promise<WebAuthnCredentialView> {
    const cleanName = (name || '').trim();
    const existing = await this.credentialModel
      .query()
      .where({ id: credentialRecordId, userId })
      .first();

    if (!existing) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_CREDENTIAL_NOT_FOUND,
        'Security key or passkey not found.',
        null,
        HttpStatus.NOT_FOUND,
      );
    }

    const updated = await this.credentialModel
      .query()
      .patchAndFetchById(existing.id, { name: cleanName.slice(0, 100) });

    return toView(updated);
  }

  /**
   * Starts WebAuthn reauthentication for removing a credential (used by
   * passwordless accounts such as Google-only users).
   */
  public async startCredentialDelete(
    userId: number,
    credentialRecordId: number,
  ): Promise<{ challengeToken: string; optionsJson: string }> {
    const user = await this.systemUserModel.query().findById(userId);
    if (user?.password) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
        'Confirm your password to remove this credential.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const allCreds = await this.credentialModel.query().where('userId', userId);
    const target = allCreds.find((c) => c.id === credentialRecordId);

    if (!target) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_CREDENTIAL_NOT_FOUND,
        'Security key or passkey not found.',
        null,
        HttpStatus.NOT_FOUND,
      );
    }

    const { rpID } = this.resolveRpConfig();
    const authOptions = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      allowCredentials: allCreds.map((cred) => ({
        id: cred.credentialId,
        transports: parseTransports(cred.transports),
      })),
    });

    const challengeToken = randomToken();
    await this.storeChallenge({
      tokenKey: this.tokenKey('delete_cred', challengeToken),
      userId,
      purpose: 'delete_cred',
      challenge: authOptions.challenge,
    });

    return {
      challengeToken,
      optionsJson: JSON.stringify(authOptions),
    };
  }

  /**
   * Removes one registered credential after reauthentication: password for
   * accounts with a password, or a UV-required WebAuthn assertion for
   * passwordless (e.g. Google-only) accounts. Refuses removing the last MFA
   * method when any active organization the user belongs to requires MFA.
   */
  public async deleteCredential(
    userId: number,
    credentialRecordId: number,
    auth: {
      password?: string;
      challengeToken?: string;
      credentialJson?: string;
    },
  ): Promise<void> {
    const user = await this.systemUserModel.query().findById(userId);
    if (!user) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
        'Authentication verification failed.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    if (user.password) {
      const passwordValid =
        !!auth.password && (await user.checkPassword(auth.password));
      if (!passwordValid) {
        throw new ServiceError(
          TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
          'The password is not correct.',
          null,
          HttpStatus.BAD_REQUEST,
        );
      }
    } else {
      const allCreds = await this.credentialModel
        .query()
        .where('userId', userId);
      if (!auth.challengeToken || !auth.credentialJson) {
        throw new ServiceError(
          TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
          'Verify with a security key or passkey to remove this credential.',
          null,
          HttpStatus.BAD_REQUEST,
        );
      }
      const challengeRow = await this.consumeChallenge(
        this.tokenKey('delete_cred', auth.challengeToken),
        'delete_cred',
        userId,
      );
      if (!challengeRow) {
        throw new ServiceError(
          TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
          'The security key challenge has expired. Try again.',
          null,
          HttpStatus.BAD_REQUEST,
        );
      }
      const response = parseJsonPayload<AuthenticationResponseJSON>(
        auth.credentialJson,
      );
      const verifierCred = response?.id
        ? allCreds.find((c) => c.credentialId === response.id)
        : undefined;
      if (!verifierCred || !response) {
        throw new ServiceError(
          TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
          'Could not verify the security key or passkey.',
          null,
          HttpStatus.BAD_REQUEST,
        );
      }
      const valid = await this.verifyAssertionAgainstStored(
        verifierCred,
        response,
        challengeRow.challenge,
        true,
      );
      if (!valid) {
        throw new ServiceError(
          TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
          'Could not verify the security key or passkey.',
          null,
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    // Serialize MFA removals per user inside one transaction so concurrent
    // deletions cannot bypass the last-key org policy or skip recovery-code
    // cleanup.
    await this.credentialModel.transaction(async (trx) => {
      await this.systemUserModel
        .query(trx)
        .where('id', userId)
        .forUpdate()
        .first();

      const currentCreds = await this.credentialModel
        .query(trx)
        .where('userId', userId)
        .forUpdate();
      const target = currentCreds.find((c) => c.id === credentialRecordId);

      if (!target) {
        throw new ServiceError(
          TWO_FACTOR_ERRORS.WEBAUTHN_CREDENTIAL_NOT_FOUND,
          'Security key or passkey not found.',
          null,
          HttpStatus.NOT_FOUND,
        );
      }

      const isLastKey = currentCreds.length === 1;
      const totpEnabled = isLastKey
        ? await this.twoFactorService.isEnabled(userId, trx)
        : false;

      if (isLastKey && !totpEnabled) {
        const orgRequired = await this.policyService.isRequiredForUser(
          userId,
          user.tenantId,
        );
        if (orgRequired) {
          throw new ServiceError(
            TWO_FACTOR_ERRORS.WEBAUTHN_LAST_METHOD_REQUIRED,
            'Your organization requires two-factor authentication. Add another method before removing your last key.',
            null,
            HttpStatus.BAD_REQUEST,
          );
        }
      }

      await this.credentialModel
        .query(trx)
        .where({ id: target.id, userId })
        .delete();

      // Clear shared recovery codes when no primary MFA method remains.
      if (isLastKey && !totpEnabled) {
        await this.twoFactorService.clearRecoveryCodes(userId, trx);
      }
    });
  }

  /**
   * Prepares WebAuthn authentication options for an in-progress MFA sign-in
   * challenge (`POST /auth/signin/mfa/prepare` with `method: 'webauthn'`).
   */
  public async prepareMfaVerification(
    userId: number,
    mfaChallengeToken: string,
  ): Promise<{ optionsJson: string }> {
    const creds = await this.credentialModel.query().where('userId', userId);
    const { rpID } = this.resolveRpConfig();

    const authOptions = await generateAuthenticationOptions({
      rpID,
      userVerification: 'preferred',
      allowCredentials: creds.map((cred) => ({
        id: cred.credentialId,
        transports: parseTransports(cred.transports),
      })),
    });

    await this.storeChallenge({
      tokenKey: this.tokenKey('mfa_verify', mfaChallengeToken),
      userId,
      purpose: 'mfa_verify',
      challenge: authOptions.challenge,
    });

    return { optionsJson: JSON.stringify(authOptions) };
  }

  /**
   * Verifies a WebAuthn assertion for an MFA second-factor challenge.
   */
  public async verifyMfaAssertion(
    userId: number,
    mfaChallengeToken: string,
    credentialJson: string,
  ): Promise<boolean> {
    if (!mfaChallengeToken || !credentialJson) {
      return false;
    }

    const challengeRow = await this.consumeChallenge(
      this.tokenKey('mfa_verify', mfaChallengeToken),
      'mfa_verify',
      userId,
    );
    if (!challengeRow) {
      return false;
    }

    const response =
      parseJsonPayload<AuthenticationResponseJSON>(credentialJson);
    if (!response?.id) {
      return false;
    }

    const stored = await this.credentialModel
      .query()
      .where({ userId, credentialId: response.id })
      .first();
    if (!stored) {
      return false;
    }

    return this.verifyAssertionAgainstStored(
      stored,
      response,
      challengeRow.challenge,
      false,
    );
  }

  /**
   * Starts passwordless discoverable passkey sign-in (public route).
   */
  public async startPasskeySignin(
    rememberMe = false,
  ): Promise<{ challengeToken: string; optionsJson: string }> {
    const { rpID } = this.resolveRpConfig();
    const authOptions = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
    });

    const challengeToken = randomToken();
    await this.storeChallenge({
      tokenKey: this.tokenKey('passkey_signin', challengeToken),
      userId: null,
      purpose: 'passkey_signin',
      challenge: authOptions.challenge,
      rememberMe,
    });

    return {
      challengeToken,
      optionsJson: JSON.stringify(authOptions),
    };
  }

  /**
   * Verifies a passwordless discoverable passkey assertion (requires UV).
   */
  public async verifyPasskeySignin(
    challengeToken: string,
    credentialJson: string,
  ): Promise<PasskeySigninResult> {
    const challengeRow = await this.consumeChallenge(
      this.tokenKey('passkey_signin', challengeToken),
      'passkey_signin',
      null,
    );
    if (!challengeRow) {
      throw new TwoFactorChallengeInvalidException();
    }

    const response =
      parseJsonPayload<AuthenticationResponseJSON>(credentialJson);
    if (!response?.id) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the passkey.',
        null,
        HttpStatus.UNAUTHORIZED,
      );
    }

    const stored = await this.credentialModel
      .query()
      .where('credentialId', response.id)
      .first();
    if (!stored) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the passkey.',
        null,
        HttpStatus.UNAUTHORIZED,
      );
    }

    const user = await this.systemUserModel.query().findById(stored.userId);
    if (!user) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the passkey.',
        null,
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (user.active === false) {
      throw new UnauthorizedException({
        message: 'The user account is inactive.',
        errors: [{ type: AUTH_ERRORS.USER_INACTIVE }],
      });
    }

    const valid = await this.verifyAssertionAgainstStored(
      stored,
      response,
      challengeRow.challenge,
      true,
    );
    if (!valid) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the passkey.',
        null,
        HttpStatus.UNAUTHORIZED,
      );
    }

    return {
      user,
      rememberMe: Boolean(challengeRow.rememberMe),
    };
  }

  /**
   * Starts recovery-code rotation verified by an enrolled WebAuthn credential
   * (so WebAuthn-only users can rotate recovery codes without enrolling TOTP).
   */
  public async startRecoveryCodeRotation(
    userId: number,
  ): Promise<{ challengeToken: string; optionsJson: string }> {
    const creds = await this.credentialModel.query().where('userId', userId);
    if (creds.length === 0) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.NOT_ENABLED,
        'No security keys or passkeys are registered for this account.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const user = await this.systemUserModel.query().findById(userId);
    const { rpID } = this.resolveRpConfig();
    const authOptions = await generateAuthenticationOptions({
      rpID,
      userVerification: user?.password ? 'preferred' : 'required',
      allowCredentials: creds.map((cred) => ({
        id: cred.credentialId,
        transports: parseTransports(cred.transports),
      })),
    });

    const challengeToken = randomToken();
    await this.storeChallenge({
      tokenKey: this.tokenKey('recovery_regen', challengeToken),
      userId,
      purpose: 'recovery_regen',
      challenge: authOptions.challenge,
    });

    return {
      challengeToken,
      optionsJson: JSON.stringify(authOptions),
    };
  }

  /**
   * Confirms recovery-code rotation with password (when set) plus WebAuthn
   * assertion, replacing the user's shared recovery codes.
   */
  public async confirmRecoveryCodeRotation(
    userId: number,
    password: string | undefined,
    challengeToken: string,
    credentialJson: string,
  ): Promise<string[]> {
    const user = await this.systemUserModel.query().findById(userId);
    if (!user) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
        'The password or security key verification failed.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const requiresPassword = Boolean(user.password);
    if (requiresPassword) {
      const passwordValid = !!password && (await user.checkPassword(password));
      if (!passwordValid) {
        throw new ServiceError(
          TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
          'The password is not correct.',
          null,
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    const challengeRow = await this.consumeChallenge(
      this.tokenKey('recovery_regen', challengeToken),
      'recovery_regen',
      userId,
    );
    if (!challengeRow) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
        'The security key challenge has expired. Try again.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const response =
      parseJsonPayload<AuthenticationResponseJSON>(credentialJson);
    if (!response?.id) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the security key or passkey.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const stored = await this.credentialModel
      .query()
      .where({ userId, credentialId: response.id })
      .first();
    if (!stored) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the security key or passkey.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    const valid = await this.verifyAssertionAgainstStored(
      stored,
      response,
      challengeRow.challenge,
      !requiresPassword,
    );
    if (!valid) {
      throw new ServiceError(
        TWO_FACTOR_ERRORS.WEBAUTHN_VERIFICATION_FAILED,
        'Could not verify the security key or passkey.',
        null,
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.twoFactorService.rotateRecoveryCodes(userId);
  }

  /**
   * Removes all WebAuthn records for a user (used by admin CLI recovery).
   */
  public async removeAll(userId: number): Promise<void> {
    await this.credentialModel.transaction(async (trx) => {
      await this.challengeModel.query(trx).where('userId', userId).delete();
      await this.credentialModel.query(trx).where('userId', userId).delete();
    });
  }

  private async verifyAssertionAgainstStored(
    stored: UserWebAuthnCredential,
    response: AuthenticationResponseJSON,
    expectedChallenge: string,
    requireUserVerification: boolean,
  ): Promise<boolean> {
    const { rpID, expectedOrigin } = this.resolveRpConfig();
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin,
        expectedRPID: rpID,
        requireUserVerification,
        credential: {
          id: stored.credentialId,
          publicKey: new Uint8Array(Buffer.from(stored.publicKey, 'base64url')),
          counter: Number(stored.counter ?? 0),
          transports: parseTransports(stored.transports),
        },
      });
    } catch (error) {
      this.logger.warn(
        `WebAuthn verification failed for credential ${stored.id}: ${error?.message}`,
      );
      return false;
    }

    if (!verification.verified || !verification.authenticationInfo) {
      return false;
    }

    const { newCounter, credentialDeviceType, credentialBackedUp } =
      verification.authenticationInfo;

    // Persist the signature counter atomically so concurrent assertions cannot
    // move a positive counter backwards or both succeed with the same counter.
    const updateQuery = this.credentialModel
      .query()
      .patch({
        counter: newCounter,
        deviceType: credentialDeviceType ?? stored.deviceType ?? null,
        backedUp:
          typeof credentialBackedUp === 'boolean'
            ? credentialBackedUp
            : stored.backedUp,
        lastUsedAt: new Date(),
      })
      .where('id', stored.id);

    if (newCounter > 0) {
      updateQuery.where('counter', '<', newCounter);
    } else {
      updateQuery.where('counter', 0);
    }

    const updated = await updateQuery;
    if (Number(updated) !== 1) {
      this.logger.warn(
        `WebAuthn counter update rejected for credential ${stored.id} (newCounter=${newCounter})`,
      );
      return false;
    }

    return true;
  }

  private tokenKey(purpose: WebAuthnChallengePurpose, token: string): string {
    return `${purpose}:${token}`;
  }

  private async storeChallenge(params: {
    tokenKey: string;
    userId: number | null;
    purpose: WebAuthnChallengePurpose;
    challenge: string;
    rememberMe?: boolean;
  }): Promise<void> {
    const now = new Date();
    const tokenHash = sha256(params.tokenKey);
    const expiresAt = new Date(
      now.getTime() + WEBAUTHN_CHALLENGE_TTL_SECONDS * 1000,
    );

    // Prune expired/consumed rows so public passkey requests do not grow unbounded.
    await this.removeStaleChallenges(now);

    // Replace any unconsumed challenge for the same tokenHash (e.g. re-prepare).
    await this.challengeModel.query().where('tokenHash', tokenHash).delete();
    await this.challengeModel.query().insert({
      tokenHash,
      userId: params.userId,
      purpose: params.purpose,
      challenge: params.challenge,
      rememberMe: Boolean(params.rememberMe),
      expiresAt,
    });
  }

  private async removeStaleChallenges(now = new Date()): Promise<void> {
    await this.challengeModel
      .query()
      .where('expiresAt', '<', now)
      .orWhereNotNull('consumedAt')
      .delete();
  }

  /**
   * Atomically consumes a matching, unexpired, unused WebAuthn challenge.
   */
  private async consumeChallenge(
    tokenKey: string,
    purpose: WebAuthnChallengePurpose,
    userId: number | null,
  ): Promise<WebAuthnChallenge | null> {
    const tokenHash = sha256(tokenKey);
    const now = new Date();
    const row = await this.challengeModel
      .query()
      .where({ tokenHash, purpose })
      .whereNull('consumedAt')
      .where('expiresAt', '>', now)
      .first();

    if (!row) {
      return null;
    }
    if (userId !== null && row.userId !== userId) {
      return null;
    }

    const updated = await this.challengeModel
      .query()
      .patch({ consumedAt: now })
      .where('id', row.id)
      .whereNull('consumedAt');

    return updated === 1 ? row : null;
  }
}
