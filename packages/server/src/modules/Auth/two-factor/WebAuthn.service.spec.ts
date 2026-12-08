import { ConfigService } from '@nestjs/config';
import * as simplewebauthn from '@simplewebauthn/server';
import { ServiceError } from '@/modules/Items/ServiceError';
import { TwoFactorService } from './TwoFactor.service';
import { WebAuthnController } from './WebAuthn.controller';
import { WebAuthnService } from './WebAuthn.service';
import { GoogleStrategy } from '../strategies/Google.strategy';
import { GOOGLE_OAUTH_REAUTH_COOKIE } from '../strategies/GoogleOAuthState.store';
import { RecoveryCodeMfaMethod } from './methods/RecoveryCodeMfaMethod';
import { TwoFactorChallengeInvalidException } from './TwoFactor.exceptions';
import { TWO_FACTOR_ERRORS } from './TwoFactor.constants';
import { generateTotpCode, generateTotpSecret } from './totp';

jest.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: jest.fn(),
  verifyRegistrationResponse: jest.fn(),
  generateAuthenticationOptions: jest.fn(),
  verifyAuthenticationResponse: jest.fn(),
}));

describe('WebAuthnService', () => {
  const mockedWebAuthn = simplewebauthn as jest.Mocked<typeof simplewebauthn>;

  const createFixture = (configValues: Record<string, string> = {}) => {
    const credentials: any[] = [];
    const challenges: any[] = [];
    let nextCredId = 1;
    let nextChalId = 1;

    const user = {
      id: 7,
      email: 'owner@example.com',
      firstName: 'Alex',
      lastName: 'Rivera',
      active: true,
      password: 'hashed-password',
      googleId: 'google-sub-7',
      checkPassword: jest.fn().mockResolvedValue(true),
    };

    let trxQueue: Promise<any> = Promise.resolve();
    const userRowForUpdate = jest.fn();
    const credForUpdate = jest.fn();

    const credentialModel: any = {
      name: 'UserWebAuthnCredential',
      transaction: jest.fn((fn: any) => {
        const trx = { id: 'trx-handle' };
        const run = trxQueue.then(() => fn(trx));
        trxQueue = run.catch(() => undefined);
        return run;
      }),
      query: jest.fn(() => {
        const filters: Record<string, any> = {};
        let ltField: [string, number] | null = null;
        let patchData: any = null;
        const matchCreds = () =>
          credentials.filter((r) => {
            if (!Object.entries(filters).every(([k, v]) => r[k] === v)) {
              return false;
            }
            if (ltField && !(Number(r[ltField[0]]) < ltField[1])) {
              return false;
            }
            return true;
          });
        const builder: any = {
          where(a: any, b?: any, c?: any) {
            if (c !== undefined && b === '<') {
              ltField = [a, c];
            } else if (typeof a === 'string') {
              filters[a] = b;
            } else {
              Object.assign(filters, a);
            }
            return builder;
          },
          select() {
            return builder;
          },
          forUpdate() {
            credForUpdate();
            return builder;
          },
          patch(data: any) {
            patchData = data;
            return builder;
          },
          orderBy() {
            return Promise.resolve([...matchCreds()]);
          },
          first() {
            return Promise.resolve(matchCreds()[0]);
          },
          delete() {
            const matched = matchCreds();
            matched.forEach((m) => {
              const i = credentials.indexOf(m);
              if (i >= 0) credentials.splice(i, 1);
            });
            return Promise.resolve(matched.length);
          },
          insertAndFetch(data: any) {
            const row = {
              id: nextCredId++,
              createdAt: new Date('2026-11-28T00:00:00Z'),
              updatedAt: new Date('2026-11-28T00:00:00Z'),
              lastUsedAt: null,
              ...data,
            };
            credentials.push(row);
            return Promise.resolve(row);
          },
          patchAndFetchById(id: number, patch: any) {
            const row = credentials.find((c) => c.id === id);
            Object.assign(row, patch);
            return Promise.resolve(row);
          },
          then(resolve: any, reject: any) {
            if (patchData) {
              const matched = matchCreds();
              matched.forEach((m) => Object.assign(m, patchData));
              return Promise.resolve(matched.length).then(resolve, reject);
            }
            return Promise.resolve(matchCreds()).then(resolve, reject);
          },
        };
        return builder;
      }),
    };

    const challengeModel: any = {
      name: 'WebAuthnChallenge',
      query: jest.fn(() => {
        const filters: Record<string, any> = {};
        let nullField: string | null = null;
        let gtField: [string, Date] | null = null;
        let ltField: [string, Date] | null = null;
        let orNotNullField: string | null = null;
        let patchData: any = null;

        const match = () =>
          challenges.filter((r) => {
            if (ltField || orNotNullField) {
              const isLt = ltField
                ? new Date(r[ltField[0]]) < ltField[1]
                : false;
              const isNotNull = orNotNullField
                ? r[orNotNullField] != null
                : false;
              return isLt || isNotNull;
            }
            if (!Object.entries(filters).every(([k, v]) => r[k] === v)) {
              return false;
            }
            if (nullField && r[nullField] != null) return false;
            if (gtField && !(new Date(r[gtField[0]]) > gtField[1]))
              return false;
            return true;
          });

        const builder: any = {
          where(a: any, b?: any, c?: any) {
            if (c !== undefined && b === '>') {
              gtField = [a, c];
            } else if (c !== undefined && b === '<') {
              ltField = [a, c];
            } else if (typeof a === 'string') {
              filters[a] = b;
            } else {
              Object.assign(filters, a);
            }
            return builder;
          },
          whereNull(field: string) {
            nullField = field;
            return builder;
          },
          orWhereNotNull(field: string) {
            orNotNullField = field;
            return builder;
          },
          first() {
            return Promise.resolve(match()[0]);
          },
          insert(data: any) {
            const row = {
              id: nextChalId++,
              consumedAt: null,
              createdAt: new Date(),
              ...data,
            };
            challenges.push(row);
            return Promise.resolve(row);
          },
          patch(data: any) {
            patchData = data;
            return builder;
          },
          delete() {
            const matched = match();
            matched.forEach((m) => {
              const i = challenges.indexOf(m);
              if (i >= 0) challenges.splice(i, 1);
            });
            return Promise.resolve(matched.length);
          },
          then(resolve: any, reject: any) {
            if (patchData) {
              const matched = match();
              matched.forEach((m) => Object.assign(m, patchData));
              return Promise.resolve(matched.length).then(resolve, reject);
            }
            return Promise.resolve(match()).then(resolve, reject);
          },
        };
        return builder;
      }),
    };

    const systemUserModel: any = {
      query: () => ({
        findById: jest
          .fn()
          .mockImplementation((id: number) =>
            Promise.resolve(id === user.id ? user : undefined),
          ),
        where: jest.fn().mockImplementation((_col: string, id: number) => ({
          forUpdate: () => {
            userRowForUpdate(id);
            return {
              first: () => Promise.resolve(id === user.id ? user : undefined),
            };
          },
        })),
      }),
    };

    const twoFactorService: any = {
      isEnabled: jest.fn().mockResolvedValue(false),
      verifySecondFactor: jest.fn().mockResolvedValue(true),
      ensureRecoveryCodes: jest.fn().mockResolvedValue(['aaaa-bbbb-cccc-dddd']),
      clearRecoveryCodes: jest.fn().mockResolvedValue(undefined),
      rotateRecoveryCodes: jest.fn().mockResolvedValue(['new1-new2-new3-new4']),
      hasRecoveryCodes: jest.fn().mockResolvedValue(true),
      findMatchingRecoveryCodeId: jest.fn().mockResolvedValue(42),
      consumeRecoveryCodeById: jest.fn().mockResolvedValue(true),
      consumeRecoveryCode: jest.fn().mockResolvedValue(true),
    };

    const policyService: any = {
      isRequiredForOrganization: jest.fn().mockResolvedValue(false),
      isRequiredForUser: jest.fn().mockResolvedValue(false),
    };

    const configMap: Record<string, any> = {
      'app.baseUrl': 'https://books.example.com',
      'twoFactor.issuer': 'Bigcapital',
      'google.enabled': true,
      ...configValues,
    };
    const configService = {
      get: jest.fn((key: string) => configMap[key]),
    } as unknown as ConfigService;

    const service = new WebAuthnService(
      credentialModel,
      challengeModel,
      systemUserModel,
      twoFactorService,
      policyService,
      configService,
    );

    return {
      service,
      user,
      credentials,
      challenges,
      twoFactorService,
      policyService,
      userRowForUpdate,
      credForUpdate,
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('resolveRpConfig', () => {
    it('derives rpID and expectedOrigin from BASE_URL when explicit overrides are unset', () => {
      const { service } = createFixture({
        'app.baseUrl': 'https://accounting.example.org/app',
      });

      expect(service.resolveRpConfig()).toEqual({
        rpID: 'accounting.example.org',
        rpName: 'Bigcapital',
        expectedOrigin: 'https://accounting.example.org',
      });
    });

    it('supports explicit WEBAUTHN_RP_ID, WEBAUTHN_RP_NAME, and comma-separated WEBAUTHN_ORIGIN', () => {
      const { service } = createFixture({
        'twoFactor.webauthnRpId': 'example.org',
        'twoFactor.webauthnRpName': 'Acme Books',
        'twoFactor.webauthnOrigin':
          'https://app.example.org, https://books.example.org',
      });

      expect(service.resolveRpConfig()).toEqual({
        rpID: 'example.org',
        rpName: 'Acme Books',
        expectedOrigin: [
          'https://app.example.org',
          'https://books.example.org',
        ],
      });
    });
  });

  describe('registration', () => {
    it('generates options, verifies attestation, stores credential, and returns recovery codes on first MFA enrollment', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-challenge-123',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);
      mockedWebAuthn.verifyRegistrationResponse.mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: 'cred-abc',
            publicKey: new Uint8Array([1, 2, 3, 4]),
            counter: 0,
            transports: ['usb', 'nfc'],
          },
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
        },
      } as any);

      const started = await service.startRegistration(7, {
        reauth: { password: 'valid-pass' },
      });
      expect(started.challengeToken).toBeTruthy();
      expect(JSON.parse(started.optionsJson).challenge).toBe(
        'reg-challenge-123',
      );

      const confirmed = await service.confirmRegistration(
        7,
        started.challengeToken,
        JSON.stringify({ id: 'cred-abc' }),
        'YubiKey 5C',
      );

      expect(confirmed.credential.name).toBe('YubiKey 5C');
      expect(confirmed.credential.transports).toEqual(['usb', 'nfc']);
      expect(confirmed.recoveryCodes).toEqual(['aaaa-bbbb-cccc-dddd']);
      expect(credentials).toHaveLength(1);
      expect(twoFactorService.ensureRecoveryCodes).toHaveBeenCalledWith(
        7,
        expect.anything(),
      );

      // Single-use challenge cannot be replayed
      await expect(
        service.confirmRegistration(
          7,
          started.challengeToken,
          JSON.stringify({ id: 'cred-abc' }),
          'Replay',
        ),
      ).rejects.toThrow(ServiceError);
    });

    it('rejects Settings registration when password is missing or wrong', async () => {
      const { service, user } = createFixture();
      await expect(service.startRegistration(7)).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });

      user.checkPassword.mockResolvedValue(false);
      await expect(
        service.startRegistration(7, { reauth: { password: 'wrong' } }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });
    });

    it('rejects adding a key in Settings without an existing factor when TOTP or WebAuthn is already enabled', async () => {
      const { service, twoFactorService, credentials } = createFixture();
      twoFactorService.isEnabled.mockResolvedValue(true);

      await expect(
        service.startRegistration(7, { reauth: { password: 'valid-pass' } }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });

      twoFactorService.isEnabled.mockResolvedValue(false);
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Existing Key',
        credentialId: 'cred-existing',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 0,
      });

      await expect(
        service.startRegistration(7, { reauth: { password: 'valid-pass' } }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });
    });

    it('allows adding a key in Settings with password + TOTP code when TOTP is enabled', async () => {
      const { service, twoFactorService } = createFixture();
      twoFactorService.isEnabled.mockResolvedValue(true);
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-after-totp',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);

      const started = await service.startRegistration(7, {
        reauth: { password: 'valid-pass', code: '123456' },
      });
      expect(started.challengeToken).toBeTruthy();
      expect(twoFactorService.verifySecondFactor).toHaveBeenCalledWith(7, {
        code: '123456',
      });
    });

    it('allows adding a second key via existing WebAuthn reauthentication (UV-required for passwordless accounts)', async () => {
      const { service, user, credentials } = createFixture();
      user.password = '' as any;
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Primary Passkey',
        credentialId: 'cred-primary',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 2,
      });
      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'reauth-chal-1',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 3,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          userVerified: true,
        },
      } as any);
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-second-key',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);

      const reauth = await service.startRegisterReauth(7);
      const started = await service.startRegistration(7, {
        reauth: {
          reauthChallengeToken: reauth.challengeToken,
          reauthCredentialJson: JSON.stringify({ id: 'cred-primary' }),
        },
      });
      expect(started.challengeToken).toBeTruthy();
      expect(mockedWebAuthn.verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({ requireUserVerification: true }),
      );
    });

    it('allows replacing a lost key via password + recovery code without spending the code until confirmation succeeds', async () => {
      const { service, user, credentials, twoFactorService } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Lost YubiKey',
        credentialId: 'cred-lost',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 4,
      });
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-replacement-key',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);
      mockedWebAuthn.verifyRegistrationResponse.mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: 'cred-replacement',
            publicKey: new Uint8Array([4, 5, 6]),
            counter: 0,
            transports: ['usb'],
          },
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
        },
      } as any);

      const started = await service.startRegistration(7, {
        reauth: {
          password: 'valid-pass',
          recoveryCode: 'aaaa-bbbb-cccc-dddd',
        },
      });
      expect(started.challengeToken).toBeTruthy();
      expect(twoFactorService.findMatchingRecoveryCodeId).toHaveBeenCalledWith(
        7,
        'aaaa-bbbb-cccc-dddd',
      );
      // Must NOT consume the recovery code during startRegistration (before browser prompt)
      expect(twoFactorService.consumeRecoveryCode).not.toHaveBeenCalled();
      expect(twoFactorService.consumeRecoveryCodeById).not.toHaveBeenCalled();

      // Confirm consumes the matched recovery code and ensures codes inside the same transaction
      await service.confirmRegistration(
        7,
        started.challengeToken,
        JSON.stringify({ id: 'cred-replacement' }),
        'Replacement Key',
      );
      expect(twoFactorService.consumeRecoveryCodeById).toHaveBeenCalledWith(
        7,
        42,
        expect.anything(),
      );
      expect(twoFactorService.ensureRecoveryCodes).toHaveBeenCalledWith(
        7,
        expect.anything(),
      );

      // Invalid recovery code is rejected at startRegistration
      twoFactorService.findMatchingRecoveryCodeId.mockResolvedValueOnce(null);
      await expect(
        service.startRegistration(7, {
          reauth: {
            password: 'valid-pass',
            recoveryCode: 'bad-code',
          },
        }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });

      // Passwordless account replacing a lost key requires fresh Google reauth + recovery code
      user.password = '' as any;
      await expect(
        service.startRegistration(7, {
          reauth: { recoveryCode: 'eeee-ffff-gggg-hhhh' },
        }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_GOOGLE_REAUTH_REQUIRED,
      });

      const { redirectUrl: rcRedir } = await service.startGoogleReauth(7);
      const rcPending = new URL(
        rcRedir,
        'https://books.example.com',
      ).searchParams.get('reauth')!;
      const rcVerified = await service.verifyGoogleReauthProfile(rcPending, {
        id: user.googleId,
      });
      expect(rcVerified?.proofToken).toBeTruthy();

      const startedPwless = await service.startRegistration(7, {
        reauth: {
          googleReauthToken: rcVerified!.proofToken,
          recoveryCode: 'eeee-ffff-gggg-hhhh',
        },
      });
      expect(startedPwless.challengeToken).toBeTruthy();
    });

    it('requires fresh Google reauth on passwordless accounts even when TOTP is already enabled', async () => {
      const { service, user, twoFactorService } = createFixture();
      user.password = '' as any;
      twoFactorService.isEnabled.mockResolvedValue(true);

      // TOTP code alone is rejected without primary Google reauth
      await expect(
        service.startRegistration(7, { reauth: { code: '123456' } }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_GOOGLE_REAUTH_REQUIRED,
      });

      const { redirectUrl } = await service.startGoogleReauth(7);
      const pendingToken = new URL(
        redirectUrl,
        'https://books.example.com',
      ).searchParams.get('reauth')!;
      const verified = await service.verifyGoogleReauthProfile(pendingToken, {
        id: user.googleId,
      });
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-google-plus-totp',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);

      // A mistyped TOTP code must NOT consume the Google proof so retry succeeds
      twoFactorService.verifySecondFactor.mockResolvedValueOnce(false);
      await expect(
        service.startRegistration(7, {
          reauth: {
            googleReauthToken: verified!.proofToken,
            code: '000000',
          },
        }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });

      const started = await service.startRegistration(7, {
        reauth: {
          googleReauthToken: verified!.proofToken,
          code: '123456',
        },
      });
      expect(started.challengeToken).toBeTruthy();

      // Reusing an expired/spent Google proof returns WEBAUTHN_GOOGLE_REAUTH_REQUIRED
      await expect(
        service.startRegistration(7, {
          reauth: {
            googleReauthToken: verified!.proofToken,
            code: '123456',
          },
        }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_GOOGLE_REAUTH_REQUIRED,
      });
    });

    it('requires fresh account-bound Google reauth and UV-required enrollment for first passkey on Google-only accounts', async () => {
      const { service, user } = createFixture();
      user.password = '' as any;

      // Without fresh Google reauth -> rejected with WEBAUTHN_GOOGLE_REAUTH_REQUIRED
      await expect(service.startRegistration(7)).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_GOOGLE_REAUTH_REQUIRED,
      });

      const { redirectUrl } = await service.startGoogleReauth(7);
      const pendingToken = new URL(
        redirectUrl,
        'https://books.example.com',
      ).searchParams.get('reauth')!;
      expect(pendingToken).toBeTruthy();

      // Wrong / unregistered Google profile is rejected BEFORE normal signup runs
      const authGoogleSignin = {
        validateGoogleProfile: jest.fn(),
      };
      const strategy = new GoogleStrategy(
        { get: jest.fn().mockReturnValue('http://localhost/cb') } as any,
        {} as any,
        authGoogleSignin as any,
        service,
      );
      await expect(
        strategy.validate(
          {
            headers: {
              cookie: `${GOOGLE_OAUTH_REAUTH_COOKIE}=${encodeURIComponent(pendingToken)}`,
            },
          },
          'at',
          'rt',
          { id: 'unregistered-google-sub' } as any,
        ),
      ).rejects.toThrow('Google account mismatch.');
      expect(authGoogleSignin.validateGoogleProfile).not.toHaveBeenCalled();

      // Start fresh for the real account
      const { redirectUrl: redirectUrl2 } = await service.startGoogleReauth(7);
      const pendingToken2 = new URL(
        redirectUrl2,
        'https://books.example.com',
      ).searchParams.get('reauth')!;
      const reauthReq: any = {
        headers: {
          cookie: `${GOOGLE_OAUTH_REAUTH_COOKIE}=${encodeURIComponent(pendingToken2)}`,
        },
      };
      const authedUser = await strategy.validate(reauthReq, 'at', 'rt', {
        id: user.googleId,
      } as any);
      expect(authedUser).toBe(user);
      expect(authGoogleSignin.validateGoogleProfile).not.toHaveBeenCalled();
      const proofToken: string = reauthReq.googleReauthProofToken;
      expect(proofToken).toBeTruthy();

      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-google-first',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);
      mockedWebAuthn.verifyRegistrationResponse.mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: 'cred-google-uv',
            publicKey: new Uint8Array([7, 8, 9]),
            counter: 0,
            transports: ['internal'],
          },
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
        },
      } as any);

      const started = await service.startRegistration(7, {
        reauth: { googleReauthToken: proofToken! },
      });
      expect(mockedWebAuthn.generateRegistrationOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          authenticatorSelection: expect.objectContaining({
            userVerification: 'required',
          }),
        }),
      );

      await service.confirmRegistration(
        7,
        started.challengeToken,
        JSON.stringify({ id: 'cred-google-uv' }),
        'Touch ID',
      );
      expect(mockedWebAuthn.verifyRegistrationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedChallenge: 'reg-google-first',
          requireUserVerification: true,
        }),
      );
    });

    it('rejects additional-key confirmation if its authorizing WebAuthn key or TOTP was revoked beforehand', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Authorizing Key',
        credentialId: 'cred-auth-1',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 1,
      });
      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'reauth-chal-revoke',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 2,
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
          userVerified: true,
        },
      } as any);
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-add-revoke',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);
      mockedWebAuthn.verifyRegistrationResponse.mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: 'cred-new-after-revoke',
            publicKey: new Uint8Array([9, 9, 9]),
            counter: 0,
          },
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
        },
      } as any);

      const reauth = await service.startRegisterReauth(7);
      const started = await service.startRegistration(7, {
        reauth: {
          password: 'valid-pass',
          reauthChallengeToken: reauth.challengeToken,
          reauthCredentialJson: JSON.stringify({ id: 'cred-auth-1' }),
        },
      });

      // Authorizing key is revoked before confirmation
      credentials.length = 0;

      await expect(
        service.confirmRegistration(
          7,
          started.challengeToken,
          JSON.stringify({ id: 'cred-new-after-revoke' }),
          'Sneaky Key',
        ),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
      });
      expect(credentials).toHaveLength(0);

      // Same for TOTP-authorized challenge when TOTP is disabled beforehand
      twoFactorService.isEnabled.mockResolvedValue(true);
      const startedTotp = await service.startRegistration(7, {
        reauth: { password: 'valid-pass', code: '123456' },
      });
      twoFactorService.isEnabled.mockResolvedValue(false);

      await expect(
        service.confirmRegistration(
          7,
          startedTotp.challengeToken,
          JSON.stringify({ id: 'cred-new-after-totp-revoke' }),
          'Sneaky Key 2',
        ),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
      });
      expect(credentials).toHaveLength(0);
    });

    it('rejects a pre-MFA Settings registration challenge if MFA was enabled before confirmation', async () => {
      const { service, twoFactorService } = createFixture();
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'reg-pre-mfa',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);

      const started = await service.startRegistration(7, {
        reauth: { password: 'valid-pass' },
      });

      // Victim enables TOTP before attacker confirms the pre-MFA challenge
      twoFactorService.isEnabled.mockResolvedValue(true);

      await expect(
        service.confirmRegistration(
          7,
          started.challengeToken,
          JSON.stringify({ id: 'attacker-key' }),
          'Attacker Key',
        ),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_CHALLENGE_INVALID,
      });
      expect(mockedWebAuthn.verifyRegistrationResponse).not.toHaveBeenCalled();
    });
  });

  describe('MFA verification', () => {
    it('prepares options, verifies assertion, updates counter, and rejects replay', async () => {
      const { service, credentials } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'YubiKey',
        credentialId: 'cred-1',
        publicKey: Buffer.from([9, 8, 7]).toString('base64url'),
        counter: 1,
        transports: JSON.stringify(['usb']),
        deviceType: 'singleDevice',
        backedUp: false,
        lastUsedAt: null,
        createdAt: new Date(),
      });

      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'mfa-chal-1',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 2,
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
          userVerified: false,
        },
      } as any);

      const prep = await service.prepareMfaVerification(7, 'mfa-tok-1');
      expect(JSON.parse(prep.optionsJson).challenge).toBe('mfa-chal-1');

      const ok = await service.verifyMfaAssertion(
        7,
        'mfa-tok-1',
        JSON.stringify({ id: 'cred-1' }),
      );
      expect(ok).toBe(true);
      expect(credentials[0].counter).toBe(2);
      expect(credentials[0].lastUsedAt).toBeInstanceOf(Date);

      // Replaying the same challenge token fails
      const replay = await service.verifyMfaAssertion(
        7,
        'mfa-tok-1',
        JSON.stringify({ id: 'cred-1' }),
      );
      expect(replay).toBe(false);
    });

    it('rejects out-of-order lower or duplicate positive counters without moving the stored counter backwards', async () => {
      const { service, credentials } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'YubiKey',
        credentialId: 'cred-counter',
        publicKey: Buffer.from([9, 8, 7]).toString('base64url'),
        counter: 10,
        transports: JSON.stringify(['usb']),
        deviceType: 'singleDevice',
        backedUp: false,
        lastUsedAt: null,
        createdAt: new Date(),
      });

      mockedWebAuthn.generateAuthenticationOptions
        .mockResolvedValueOnce({
          challenge: 'chal-a',
          rpId: 'books.example.com',
        } as any)
        .mockResolvedValueOnce({
          challenge: 'chal-b',
          rpId: 'books.example.com',
        } as any)
        .mockResolvedValueOnce({
          challenge: 'chal-c',
          rpId: 'books.example.com',
        } as any);

      await service.prepareMfaVerification(7, 'tok-a');
      await service.prepareMfaVerification(7, 'tok-b');
      await service.prepareMfaVerification(7, 'tok-c');

      // Higher counter (12) persists first
      let releaseSlowVerify!: () => void;
      const slowGate = new Promise<void>((resolve) => {
        releaseSlowVerify = resolve;
      });

      mockedWebAuthn.verifyAuthenticationResponse
        .mockImplementationOnce(async () => {
          await slowGate;
          return {
            verified: true,
            authenticationInfo: {
              newCounter: 11,
              credentialDeviceType: 'singleDevice',
              credentialBackedUp: false,
              userVerified: false,
            },
          } as any;
        })
        .mockResolvedValueOnce({
          verified: true,
          authenticationInfo: {
            newCounter: 12,
            credentialDeviceType: 'singleDevice',
            credentialBackedUp: false,
            userVerified: false,
          },
        } as any)
        .mockResolvedValueOnce({
          verified: true,
          authenticationInfo: {
            newCounter: 12,
            credentialDeviceType: 'singleDevice',
            credentialBackedUp: false,
            userVerified: false,
          },
        } as any);

      // Start tok-a (will verify with counter 11 after tok-b finishes with 12)
      const pendingA = service.verifyMfaAssertion(
        7,
        'tok-a',
        JSON.stringify({ id: 'cred-counter' }),
      );
      const okB = await service.verifyMfaAssertion(
        7,
        'tok-b',
        JSON.stringify({ id: 'cred-counter' }),
      );
      expect(okB).toBe(true);
      expect(credentials[0].counter).toBe(12);

      // Release tok-a: its stale counter (11 < 12) must be rejected without lowering stored counter
      releaseSlowVerify();
      expect(await pendingA).toBe(false);
      expect(credentials[0].counter).toBe(12);

      // Duplicate positive counter (12 === 12) must also be rejected atomically
      const dupC = await service.verifyMfaAssertion(
        7,
        'tok-c',
        JSON.stringify({ id: 'cred-counter' }),
      );
      expect(dupC).toBe(false);
      expect(credentials[0].counter).toBe(12);
    });

    it('accepts counter-less passkeys where both stored and new counter are 0', async () => {
      const { service, credentials } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Touch ID',
        credentialId: 'cred-zero',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 0,
        transports: JSON.stringify(['internal']),
        deviceType: 'multiDevice',
        backedUp: true,
        lastUsedAt: null,
        createdAt: new Date(),
      });

      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'chal-zero',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 0,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          userVerified: true,
        },
      } as any);

      await service.prepareMfaVerification(7, 'tok-zero');
      expect(
        await service.verifyMfaAssertion(
          7,
          'tok-zero',
          JSON.stringify({ id: 'cred-zero' }),
        ),
      ).toBe(true);
      expect(credentials[0].counter).toBe(0);
    });
  });

  describe('passwordless passkey sign-in', () => {
    it('requires user verification and returns the authenticated user', async () => {
      const { service, credentials, user } = createFixture();
      credentials.push({
        id: 2,
        userId: 7,
        name: 'Touch ID',
        credentialId: 'passkey-1',
        publicKey: Buffer.from([5, 6, 7]).toString('base64url'),
        counter: 0,
        transports: JSON.stringify(['internal']),
        deviceType: 'multiDevice',
        backedUp: true,
        lastUsedAt: null,
        createdAt: new Date(),
      });

      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'pk-chal-1',
        rpId: 'books.example.com',
        userVerification: 'required',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 1,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          userVerified: true,
        },
      } as any);

      const opts = await service.startPasskeySignin(true);
      const result = await service.verifyPasskeySignin(
        opts.challengeToken,
        JSON.stringify({ id: 'passkey-1' }),
      );

      expect(result.user.id).toBe(user.id);
      expect(result.rememberMe).toBe(true);
      expect(mockedWebAuthn.verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          requireUserVerification: true,
          expectedChallenge: 'pk-chal-1',
        }),
      );

      // Replaying fails with challenge invalid
      await expect(
        service.verifyPasskeySignin(
          opts.challengeToken,
          JSON.stringify({ id: 'passkey-1' }),
        ),
      ).rejects.toThrow(TwoFactorChallengeInvalidException);
    });

    it('rejects suspended (inactive) users during passkey sign-in', async () => {
      const { service, credentials, user } = createFixture();
      user.active = false;
      credentials.push({
        id: 2,
        userId: 7,
        name: 'Touch ID',
        credentialId: 'passkey-inactive',
        publicKey: Buffer.from([5, 6, 7]).toString('base64url'),
        counter: 0,
        transports: JSON.stringify(['internal']),
      });

      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'pk-chal-inactive',
        rpId: 'books.example.com',
        userVerification: 'required',
      } as any);

      const opts = await service.startPasskeySignin(false);
      await expect(
        service.verifyPasskeySignin(
          opts.challengeToken,
          JSON.stringify({ id: 'passkey-inactive' }),
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errors: [{ type: 'USER_INACTIVE' }],
        }),
      });
      expect(
        mockedWebAuthn.verifyAuthenticationResponse,
      ).not.toHaveBeenCalled();
    });
  });

  describe('recovery-code rotation via WebAuthn', () => {
    it('rotates shared recovery codes after password + WebAuthn verification', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'YubiKey',
        credentialId: 'cred-rot-1',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 3,
        transports: JSON.stringify(['usb']),
      });
      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'rot-chal-1',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 4,
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
          userVerified: true,
        },
      } as any);

      const started = await service.startRecoveryCodeRotation(7);
      const codes = await service.confirmRecoveryCodeRotation(
        7,
        'valid-pass',
        started.challengeToken,
        JSON.stringify({ id: 'cred-rot-1' }),
      );

      expect(codes).toEqual(['new1-new2-new3-new4']);
      expect(twoFactorService.rotateRecoveryCodes).toHaveBeenCalledWith(7);
      expect(credentials[0].counter).toBe(4);
    });

    it('rejects wrong password before consuming the challenge', async () => {
      const { service, credentials, user } = createFixture();
      user.checkPassword.mockResolvedValue(false);
      credentials.push({
        id: 1,
        userId: 7,
        name: 'YubiKey',
        credentialId: 'cred-rot-2',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 0,
      });
      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'rot-chal-2',
        rpId: 'books.example.com',
      } as any);

      const started = await service.startRecoveryCodeRotation(7);
      await expect(
        service.confirmRecoveryCodeRotation(
          7,
          'wrong-pass',
          started.challengeToken,
          JSON.stringify({ id: 'cred-rot-2' }),
        ),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });
    });

    it('allows passwordless (Google-only) accounts to rotate recovery codes with UV-required WebAuthn', async () => {
      const { service, credentials, user } = createFixture();
      user.password = '' as any;
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Touch ID',
        credentialId: 'cred-rot-3',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 0,
      });
      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'rot-chal-3',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 1,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          userVerified: true,
        },
      } as any);

      const started = await service.startRecoveryCodeRotation(7);
      const codes = await service.confirmRecoveryCodeRotation(
        7,
        undefined,
        started.challengeToken,
        JSON.stringify({ id: 'cred-rot-3' }),
      );

      expect(codes).toEqual(['new1-new2-new3-new4']);
      expect(mockedWebAuthn.verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({ requireUserVerification: true }),
      );
    });
  });

  describe('deleteCredential', () => {
    it('blocks removing the last key when any active org requires MFA (resolved server-side without header)', async () => {
      const { service, credentials, policyService } = createFixture();
      policyService.isRequiredForUser.mockResolvedValue(true);
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Only Key',
        credentialId: 'cred-only',
        publicKey: 'abc',
        counter: 0,
      });

      await expect(
        service.deleteCredential(7, 1, {
          password: 'valid-pass',
          recoveryCode: 'aaaa-bbbb-cccc-dddd',
        }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_LAST_METHOD_REQUIRED,
      });
      expect(policyService.isRequiredForUser).toHaveBeenCalledWith(
        7,
        undefined,
      );
      expect(credentials).toHaveLength(1);
    });

    it('rejects password-only removal without a second factor on password-backed accounts', async () => {
      const { service, credentials } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Only Key',
        credentialId: 'cred-only',
        publicKey: 'abc',
        counter: 0,
      });

      await expect(
        service.deleteCredential(7, 1, { password: 'valid-pass' }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });
      expect(credentials).toHaveLength(1);
    });

    it('rejects wrong password', async () => {
      const { service, user, credentials } = createFixture();
      user.checkPassword.mockResolvedValue(false);
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Key',
        credentialId: 'cred-1',
        publicKey: 'abc',
        counter: 0,
      });

      await expect(
        service.deleteCredential(7, 1, {
          password: 'wrong-pass',
          recoveryCode: 'aaaa-bbbb-cccc-dddd',
        }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });
    });

    it('clears shared recovery codes when removing the last key and TOTP is off', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Only Key',
        credentialId: 'cred-only',
        publicKey: 'abc',
        counter: 0,
      });

      await service.deleteCredential(7, 1, {
        password: 'valid-pass',
        recoveryCode: 'aaaa-bbbb-cccc-dddd',
      });

      expect(credentials).toHaveLength(0);
      expect(twoFactorService.consumeRecoveryCodeById).toHaveBeenCalledWith(
        7,
        42,
        expect.anything(),
      );
      expect(twoFactorService.clearRecoveryCodes).toHaveBeenCalledWith(
        7,
        expect.anything(),
      );
    });

    it('keeps recovery codes when removing a key while TOTP remains enabled', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      twoFactorService.isEnabled.mockResolvedValue(true);
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Key',
        credentialId: 'cred-1',
        publicKey: 'abc',
        counter: 0,
      });

      await service.deleteCredential(7, 1, {
        password: 'valid-pass',
        code: '123456',
      });

      expect(credentials).toHaveLength(0);
      expect(twoFactorService.clearRecoveryCodes).not.toHaveBeenCalled();
    });

    it('allows passwordless (Google-only) accounts to remove a lost key via UV-required WebAuthn assertion from another key', async () => {
      const { service, user, credentials } = createFixture();
      user.password = '' as any;
      credentials.push(
        {
          id: 1,
          userId: 7,
          name: 'Lost Key',
          credentialId: 'cred-lost',
          publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
          counter: 0,
        },
        {
          id: 2,
          userId: 7,
          name: 'Working Passkey',
          credentialId: 'cred-working',
          publicKey: Buffer.from([4, 5, 6]).toString('base64url'),
          counter: 1,
        },
      );

      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'del-chal-1',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 2,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          userVerified: true,
        },
      } as any);

      const started = await service.startCredentialDelete(7, 1);
      await service.deleteCredential(7, 1, {
        challengeToken: started.challengeToken,
        credentialJson: JSON.stringify({ id: 'cred-working' }),
      });

      expect(credentials.map((c) => c.id)).toEqual([2]);
      expect(mockedWebAuthn.verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({ requireUserVerification: true }),
      );
    });

    it('allows password-backed accounts to use startCredentialDelete + WebAuthn assertion alongside password', async () => {
      const { service, credentials } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Key',
        credentialId: 'cred-pw',
        publicKey: Buffer.from([1, 2, 3]).toString('base64url'),
        counter: 0,
      });
      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'del-chal-pw',
        rpId: 'books.example.com',
      } as any);
      mockedWebAuthn.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          newCounter: 1,
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
          userVerified: false,
        },
      } as any);

      const started = await service.startCredentialDelete(7, 1);
      await service.deleteCredential(7, 1, {
        password: 'valid-pass',
        challengeToken: started.challengeToken,
        credentialJson: JSON.stringify({ id: 'cred-pw' }),
      });
      expect(credentials).toHaveLength(0);
    });

    it('serializes concurrent removals of two keys so an MFA-required user cannot remove both', async () => {
      const {
        service,
        credentials,
        policyService,
        userRowForUpdate,
        credForUpdate,
      } = createFixture();
      policyService.isRequiredForUser.mockResolvedValue(true);
      credentials.push(
        {
          id: 1,
          userId: 7,
          name: 'Key A',
          credentialId: 'cred-a',
          publicKey: 'abc',
          counter: 0,
        },
        {
          id: 2,
          userId: 7,
          name: 'Key B',
          credentialId: 'cred-b',
          publicKey: 'def',
          counter: 0,
        },
      );

      const results = await Promise.allSettled([
        service.deleteCredential(7, 1, {
          password: 'valid-pass',
          recoveryCode: 'aaaa-bbbb-cccc-dddd',
        }),
        service.deleteCredential(7, 2, {
          password: 'valid-pass',
          recoveryCode: 'eeee-ffff-gggg-hhhh',
        }),
      ]);

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.find(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );
      expect(rejected?.reason).toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_LAST_METHOD_REQUIRED,
      });
      expect(credentials).toHaveLength(1);
      expect(userRowForUpdate).toHaveBeenCalledWith(7);
      expect(credForUpdate).toHaveBeenCalled();
    });

    it('clears recovery codes when concurrent removals delete the final two keys without TOTP', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      credentials.push(
        {
          id: 1,
          userId: 7,
          name: 'Key A',
          credentialId: 'cred-a',
          publicKey: 'abc',
          counter: 0,
        },
        {
          id: 2,
          userId: 7,
          name: 'Key B',
          credentialId: 'cred-b',
          publicKey: 'def',
          counter: 0,
        },
      );

      await Promise.all([
        service.deleteCredential(7, 1, {
          password: 'valid-pass',
          recoveryCode: 'aaaa-bbbb-cccc-dddd',
        }),
        service.deleteCredential(7, 2, {
          password: 'valid-pass',
          recoveryCode: 'eeee-ffff-gggg-hhhh',
        }),
      ]);

      expect(credentials).toHaveLength(0);
      expect(twoFactorService.clearRecoveryCodes).toHaveBeenCalledTimes(1);
      expect(twoFactorService.clearRecoveryCodes).toHaveBeenCalledWith(
        7,
        expect.anything(),
      );
    });
  });

  describe('userHasPassword', () => {
    it('reports whether the account has a local password configured', async () => {
      const { service, user } = createFixture();
      expect(await service.userHasPassword(7)).toBe(true);

      user.password = '' as any;
      expect(await service.userHasPassword(7)).toBe(false);
    });
  });

  describe('mfa_setup rejects enrollment after primary factor exists', () => {
    it('rejects startRegistration(mfa_setup) once a WebAuthn key or TOTP is enrolled', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Existing Key',
        credentialId: 'existing-cred',
        publicKey: 'abc',
        counter: 0,
      });

      await expect(
        service.startRegistration(7, {
          purpose: 'mfa_setup',
          boundChallengeToken: 'stale-setup-tok',
        }),
      ).rejects.toThrow(TwoFactorChallengeInvalidException);

      credentials.length = 0;
      twoFactorService.isEnabled.mockResolvedValue(true);

      await expect(
        service.startRegistration(7, {
          purpose: 'mfa_setup',
          boundChallengeToken: 'stale-setup-tok-2',
        }),
      ).rejects.toThrow(TwoFactorChallengeInvalidException);
    });

    it('rejects confirmRegistration(mfa_setup) if a primary factor was enrolled concurrently', async () => {
      const { service, credentials } = createFixture();
      mockedWebAuthn.generateRegistrationOptions.mockResolvedValue({
        challenge: 'setup-chal-1',
        rp: { id: 'books.example.com', name: 'Bigcapital' },
      } as any);

      await service.startRegistration(7, {
        purpose: 'mfa_setup',
        boundChallengeToken: 'stale-setup-confirm',
      });

      // Simulate another setup challenge enrolling a credential first.
      credentials.push({
        id: 1,
        userId: 7,
        name: 'First Key',
        credentialId: 'first-cred',
        publicKey: 'abc',
        counter: 0,
      });

      await expect(
        service.confirmRegistration(
          7,
          'stale-setup-confirm',
          JSON.stringify({ id: 'attacker-cred' }),
          'Attacker Key',
          'mfa_setup',
        ),
      ).rejects.toThrow(TwoFactorChallengeInvalidException);
      expect(mockedWebAuthn.verifyRegistrationResponse).not.toHaveBeenCalled();
    });
  });

  describe('WebAuthnController throttling', () => {
    it('marks WebAuthnController with AUTH_THROTTLE_ROUTE metadata', () => {
      expect(
        Reflect.getMetadata('AUTH_THROTTLE_ROUTE', WebAuthnController),
      ).toBe(true);
    });
  });

  describe('stale challenge pruning', () => {
    it('prunes expired and consumed challenges before storing a new one', async () => {
      const { service, challenges } = createFixture();
      challenges.push(
        {
          id: 100,
          tokenHash: 'expired-hash',
          userId: null,
          purpose: 'passkey_signin',
          challenge: 'old',
          expiresAt: new Date(Date.now() - 60_000),
          consumedAt: null,
        },
        {
          id: 101,
          tokenHash: 'consumed-hash',
          userId: null,
          purpose: 'passkey_signin',
          challenge: 'used',
          expiresAt: new Date(Date.now() + 60_000),
          consumedAt: new Date(),
        },
        {
          id: 102,
          tokenHash: 'active-hash',
          userId: null,
          purpose: 'passkey_signin',
          challenge: 'live',
          expiresAt: new Date(Date.now() + 60_000),
          consumedAt: null,
        },
      );
      mockedWebAuthn.generateAuthenticationOptions.mockResolvedValue({
        challenge: 'fresh-chal',
        rpId: 'books.example.com',
      } as any);

      await service.startPasskeySignin(false);

      expect(challenges.map((c) => c.challenge)).toEqual([
        'live',
        'fresh-chal',
      ]);
    });
  });

  describe('RecoveryCodeMfaMethod', () => {
    it('requires an enrolled primary method (TOTP or WebAuthn) in addition to unused recovery codes', async () => {
      const { service, credentials, twoFactorService } = createFixture();
      const method = new RecoveryCodeMfaMethod(twoFactorService, service);

      // Neither TOTP nor WebAuthn enrolled -> not enrolled even if recovery codes exist
      await expect(method.isEnrolled(7)).resolves.toBe(false);

      // With a WebAuthn key -> enrolled
      credentials.push({
        id: 1,
        userId: 7,
        name: 'Key',
        credentialId: 'cred-1',
        publicKey: 'abc',
        counter: 0,
      });
      await expect(method.isEnrolled(7)).resolves.toBe(true);
    });
  });

  describe('TwoFactorService.disable with WebAuthn', () => {
    it('preserves shared recovery codes when disabling TOTP while WebAuthn credentials remain', async () => {
      const totpDelete = jest.fn().mockResolvedValue(1);
      const recoveryDelete = jest.fn().mockResolvedValue(1);
      const userTwoFactorModel: any = {
        transaction: jest.fn((fn: any) => fn({})),
        query: jest.fn(() => ({
          findById: jest.fn().mockResolvedValue({ userId: 7, isEnabled: true }),
          where: () => ({ delete: totpDelete }),
        })),
      };
      const recoveryCodeModel: any = {
        query: jest.fn(() => ({ where: () => ({ delete: recoveryDelete }) })),
      };
      const webAuthnModel: any = {
        query: jest.fn(() => ({
          where: () => ({
            select: () => ({ first: jest.fn().mockResolvedValue({ id: 1 }) }),
          }),
        })),
      };
      const systemUserModel: any = {
        query: () => ({
          findById: jest.fn().mockResolvedValue({
            id: 7,
            checkPassword: jest.fn().mockResolvedValue(true),
          }),
          where: () => ({
            forUpdate: () => ({
              first: jest.fn().mockResolvedValue({ id: 7 }),
            }),
          }),
        }),
      };

      const tfService = new TwoFactorService(
        userTwoFactorModel,
        recoveryCodeModel,
        systemUserModel,
        {} as any,
        {} as any,
        webAuthnModel,
      );
      jest.spyOn(tfService, 'isEnabled').mockResolvedValue(true);
      jest.spyOn(tfService, 'verifySecondFactor').mockResolvedValue(true);

      await tfService.disable(7, 'valid-pass', { code: '123456' });

      expect(totpDelete).toHaveBeenCalledTimes(1);
      expect(recoveryDelete).not.toHaveBeenCalled();
    });

    it('blocks disabling TOTP when no WebAuthn keys remain and an active organization requires MFA', async () => {
      const totpDelete = jest.fn().mockResolvedValue(1);
      const recoveryDelete = jest.fn().mockResolvedValue(1);
      const userTwoFactorModel: any = {
        transaction: jest.fn((fn: any) => fn({})),
        query: jest.fn(() => ({
          findById: jest.fn().mockResolvedValue({ userId: 7, isEnabled: true }),
          where: () => ({ delete: totpDelete }),
        })),
      };
      const recoveryCodeModel: any = {
        query: jest.fn(() => ({ where: () => ({ delete: recoveryDelete }) })),
      };
      const webAuthnModel: any = {
        query: jest.fn(() => ({
          where: () => ({
            select: () => ({ first: jest.fn().mockResolvedValue(undefined) }),
          }),
        })),
      };
      const systemUserModel: any = {
        query: () => ({
          findById: jest.fn().mockResolvedValue({
            id: 7,
            tenantId: 3,
            checkPassword: jest.fn().mockResolvedValue(true),
          }),
          where: () => ({
            forUpdate: () => ({
              first: jest.fn().mockResolvedValue({ id: 7, tenantId: 3 }),
            }),
          }),
        }),
      };
      const policyService: any = {
        isRequiredForUser: jest.fn().mockResolvedValue(true),
      };

      const tfService = new TwoFactorService(
        userTwoFactorModel,
        recoveryCodeModel,
        systemUserModel,
        {} as any,
        {} as any,
        webAuthnModel,
        policyService,
      );
      jest.spyOn(tfService, 'isEnabled').mockResolvedValue(true);
      jest.spyOn(tfService, 'verifySecondFactor').mockResolvedValue(true);

      await expect(
        tfService.disable(7, 'valid-pass', { code: '123456' }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.WEBAUTHN_LAST_METHOD_REQUIRED,
      });
      expect(policyService.isRequiredForUser).toHaveBeenCalledWith(7, 3);
      expect(totpDelete).not.toHaveBeenCalled();
      expect(recoveryDelete).not.toHaveBeenCalled();
    });
  });

  describe('TwoFactorService.confirmSetup with WebAuthn', () => {
    const createTotpSetupFixture = (opts?: {
      hasWebAuthn?: boolean;
      hasPassword?: boolean;
    }) => {
      const hasWebAuthn = opts?.hasWebAuthn ?? true;
      const hasPassword = opts?.hasPassword ?? true;
      const secret = generateTotpSecret();
      const validCode = generateTotpCode(secret);
      const patchFn = jest.fn().mockReturnValue({
        where: () => ({
          whereNull: () => ({
            where: jest.fn().mockResolvedValue(1),
          }),
        }),
      });
      const recoveryInsert = jest.fn().mockResolvedValue(undefined);
      const userTwoFactorModel: any = {
        transaction: jest.fn((fn: any) => fn({})),
        query: jest.fn(() => ({
          findById: jest.fn().mockResolvedValue({
            userId: 7,
            isEnabled: false,
            pendingSecret: `enc:${secret}`,
            pendingCreatedAt: new Date(),
          }),
          patch: patchFn,
        })),
      };
      const recoveryCodeModel: any = {
        transaction: jest.fn((fn: any) => fn({})),
        query: jest.fn(() => ({
          where: () => ({ delete: jest.fn().mockResolvedValue(1) }),
          insert: recoveryInsert,
        })),
      };
      const webAuthnModel: any = {
        query: jest.fn(() => ({
          where: () => ({
            select: () => ({
              first: jest
                .fn()
                .mockResolvedValue(hasWebAuthn ? { id: 1 } : undefined),
            }),
          }),
        })),
      };
      const userRow = {
        id: 7,
        password: hasPassword ? 'hashed-pw' : '',
      };
      const systemUserModel: any = {
        query: () => ({
          findById: jest.fn().mockResolvedValue(userRow),
          where: () => ({
            forUpdate: () => ({
              first: jest.fn().mockResolvedValue(userRow),
            }),
          }),
        }),
      };
      const cryptoService: any = {
        decrypt: jest.fn((val: string) => val.replace(/^enc:/, '')),
      };
      const tfService = new TwoFactorService(
        userTwoFactorModel,
        recoveryCodeModel,
        systemUserModel,
        cryptoService,
        {} as any,
        webAuthnModel,
      );
      return { tfService, validCode, patchFn, recoveryInsert };
    };

    it('rejects confirming TOTP on a WebAuthn-protected account without existing-factor proof', async () => {
      const { tfService, validCode, patchFn, recoveryInsert } =
        createTotpSetupFixture();

      await expect(tfService.confirmSetup(7, validCode)).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });
      expect(patchFn).not.toHaveBeenCalled();
      expect(recoveryInsert).not.toHaveBeenCalled();
    });

    it('allows confirming TOTP on a WebAuthn-protected account once existing-factor proof succeeds', async () => {
      const { tfService, validCode, patchFn } = createTotpSetupFixture();
      const verifyExistingFactor = jest.fn().mockResolvedValue(undefined);

      const codes = await tfService.confirmSetup(7, validCode, {
        verifyExistingFactor,
      });

      expect(verifyExistingFactor).toHaveBeenCalledTimes(1);
      expect(patchFn).toHaveBeenCalledTimes(1);
      expect(codes.length).toBeGreaterThan(0);
    });

    it('does not consume existing-factor proof when the TOTP setup code itself is invalid', async () => {
      const { tfService, patchFn } = createTotpSetupFixture();
      const verifyExistingFactor = jest.fn().mockResolvedValue(undefined);

      await expect(
        tfService.confirmSetup(7, '000000', { verifyExistingFactor }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.CODE_INVALID,
      });
      expect(verifyExistingFactor).not.toHaveBeenCalled();
      expect(patchFn).not.toHaveBeenCalled();
    });

    it('invokes verifyPasswordlessPrimary before bootstrapping TOTP on a passwordless account without WebAuthn', async () => {
      const { tfService, validCode, patchFn } = createTotpSetupFixture({
        hasWebAuthn: false,
        hasPassword: false,
      });
      const verifyPasswordlessPrimary = jest
        .fn()
        .mockRejectedValue(
          new ServiceError(
            TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
            'Confirm with Google sign-in before enabling an authenticator app.',
          ),
        );

      await expect(
        tfService.confirmSetup(7, validCode, { verifyPasswordlessPrimary }),
      ).rejects.toMatchObject({
        errorType: TWO_FACTOR_ERRORS.VERIFICATION_FAILED,
      });
      expect(verifyPasswordlessPrimary).toHaveBeenCalledTimes(1);
      expect(patchFn).not.toHaveBeenCalled();
    });
  });
});
