import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { ClsService } from 'nestjs-cls';
import type { SystemUser } from '@/modules/System/models/SystemUser';
import type { TenantsManagerService } from '@/modules/TenantDBManager/TenantsManager';
import { AccountEmailPolicy } from '../email.policy';
import { AuthSignupService } from './AuthSignup.service';

/**
 * Builds a signup service with observable user and tenant storage.
 */
function createService({
  blockDisposableEmails = true,
  signupDisabled = false,
} = {}) {
  const config = new ConfigService({
    auth: { blockDisposableEmails },
    signupRestrictions: {
      disabled: signupDisabled,
      allowedDomains: ['example.org'],
      allowedEmails: [],
    },
  });
  const query = jest.fn();
  const createTenant = jest.fn();
  const service = new AuthSignupService(
    config,
    new EventEmitter2(),
    { createTenant } as unknown as TenantsManagerService,
    {} as ClsService,
    { query } as unknown as typeof SystemUser,
    new AccountEmailPolicy(config),
  );
  return { service, query, createTenant };
}

/** Checks the shared restrictions for both signup methods. */
describe('AuthSignupService email policy', () => {
  const name = { firstName: 'Jane', lastName: 'Doe' };

  /** Allows public inboxes when the server has not opted in. */
  it('allows disposable inboxes when blocking is off and signup is open', async () => {
    const { service } = createService({ blockDisposableEmails: false });
    await expect(
      service.validateSignupRestrictions('user@mailinator.com'),
    ).resolves.toBeUndefined();
  });

  /** Keeps the signup allowlist independent of the disposable inbox setting. */
  it('still enforces the signup allowlist when blocking is off', async () => {
    const { service } = createService({
      blockDisposableEmails: false,
      signupDisabled: true,
    });
    await expect(
      service.validateSignupRestrictions('user@mailinator.com'),
    ).rejects.toMatchObject({
      errorType: 'SIGNUP_RESTRICTED_NOT_ALLOWED',
    });
  });

  it.each([
    'user@mailinator.com',
    'user+alias@Sub.MAILINATOR.com',
    '"user@alias"@mailinator.com',
    'user@mai\u200blinator.com',
    'user@yopmail.com',
    'user@guerrillamail.com',
    'user@maildrop.cc',
  ])(
    'rejects %s before checking for existing users or creating a tenant',
    /**
     * Verifies that the restriction runs even when signup is open.
     */
    async (email) => {
      const { service, query, createTenant } = createService();
      await expect(
        service.signUp({ ...name, email, password: 'StrongPassword123!' }),
      ).rejects.toMatchObject({
        errorType: 'DISPOSABLE_EMAIL_NOT_ALLOWED',
        httpStatus: 400,
      });
      expect(query).not.toHaveBeenCalled();
      expect(createTenant).not.toHaveBeenCalled();
    },
  );

  /** Verifies that a verified identity cannot bypass the new-account restriction. */
  it('rejects a new Google account with a disposable email', async () => {
    const { service, createTenant } = createService();
    await expect(
      service.signUpWithGoogle({
        ...name,
        email: 'user@10minutemail.com',
        googleId: 'google-id',
      }),
    ).rejects.toMatchObject({ errorType: 'DISPOSABLE_EMAIL_NOT_ALLOWED' });
    expect(createTenant).not.toHaveBeenCalled();
  });

  it.each([
    'mailinator.com@gmail.com',
    'user@examplemailinator.com',
    'user@mailinator.com.example.org',
    'user+alias@team.example.org',
  ])(
    'allows %s',
    /**
     * Checks that only complete domain labels match.
     */
    async (email) => {
      const { service } = createService();
      await expect(
        service.validateSignupRestrictions(email),
      ).resolves.toBeUndefined();
    },
  );
});
