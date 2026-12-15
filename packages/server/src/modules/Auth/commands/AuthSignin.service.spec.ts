import { UnauthorizedException } from '@nestjs/common';
import { events } from '@/common/events/events';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { AuthSigninService } from './AuthSignin.service';
import { ERRORS, JWT_ISSUER, JWT_AUDIENCE } from '../Auth.constants';
import { InvalidEmailPasswordException } from '../exceptions/InvalidEmailPassword.exception';
import { NoActiveWorkspaceException } from '../exceptions/NoActiveWorkspace.exception';
import { UserInactiveException } from '../exceptions/UserInactive.exception';
import { UserNotFoundException } from '../exceptions/UserNotFound.exception';

describe('AuthSigninService', () => {
  const userId = 42;
  const user = { id: userId, email: 'owner@corp.com', active: true } as any;

  /** Provides the account and membership queries used during sign-in. */
  const createService = (foundUser: any = user) => {
    const findOne = jest.fn(() => ({
      throwIfNotFound: async () => {
        if (!foundUser) {
          throw new Error('User not found');
        }
        return foundUser;
      },
    }));
    const query = jest.fn(() => ({ findOne }));
    const systemUserModel = { query } as any;
    const memberships = {
      where: jest.fn().mockReturnThis(),
      withGraphFetched: jest.fn().mockReturnThis(),
      orderBy: jest.fn(),
    };
    const clsService = { set: jest.fn() } as any;
    const jwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
    } as any;
    const eventEmitter = {
      emitAsync: jest.fn().mockResolvedValue([]),
    } as any;
    const service = new AuthSigninService(
      systemUserModel,
      {} as any,
      { query: jest.fn().mockReturnValue(memberships) } as never,
      jwtService,
      clsService,
      eventEmitter,
    );
    return {
      service,
      findOne,
      clsService,
      jwtService,
      eventEmitter,
      memberships,
    };
  };

  describe('signin', () => {
    it.each([true, 1])(
      'accepts a valid password when active is %s',
      async (active) => {
        const account = {
          ...user,
          active,
          password: 'stored-hash',
          checkPassword: jest.fn().mockResolvedValue(true),
        };
        const { service } = createService(account);

        await expect(service.signin(account.email, 'password')).resolves.toBe(
          account,
        );
      },
    );

    it.each([false, 0])(
      'rejects a valid password when active is %s',
      async (active) => {
        const { service } = createService({
          ...user,
          active,
          password: 'stored-hash',
          checkPassword: jest.fn().mockResolvedValue(true),
        });

        await expect(
          service.signin(user.email, 'password'),
        ).rejects.toMatchObject({
          response: { code: ERRORS.USER_INACTIVE },
        });
      },
    );

    it('rejects an invalid password without disclosing account inactivity', async () => {
      const { service } = createService({
        ...user,
        active: false,
        password: 'stored-hash',
        checkPassword: jest.fn().mockResolvedValue(false),
      });

      await expect(service.signin(user.email, 'invalid')).rejects.toThrow(
        InvalidEmailPasswordException,
      );
    });
  });

  describe('verifyPayload', () => {
    it('resolves the user by the id carried in sub, not by email', async () => {
      const { service, findOne, clsService } = createService();
      const payload = {
        sub: String(userId),
        iss: JWT_ISSUER,
        aud: JWT_AUDIENCE,
        iat: 1,
        exp: 2,
      };

      await service.verifyPayload(payload);

      expect(findOne).toHaveBeenCalledWith({ id: userId });
      expect(findOne).not.toHaveBeenCalledWith(
        expect.objectContaining({ email: expect.anything() }),
      );
      expect(clsService.set).toHaveBeenCalledWith('userId', userId);
    });

    it('rejects an existing session for an inactive account', async () => {
      const { service, clsService } = createService({ ...user, active: 0 });

      await expect(
        service.verifyPayload({
          sub: String(userId),
          iss: JWT_ISSUER,
          aud: JWT_AUDIENCE,
          iat: 1,
          exp: 2,
        }),
      ).rejects.toThrow(UserInactiveException);
      expect(clsService.set).not.toHaveBeenCalled();
    });

    it('throws when the user does not exist', async () => {
      const { service } = createService(null);
      const payload = {
        sub: '999',
        iss: JWT_ISSUER,
        aud: JWT_AUDIENCE,
        iat: 1,
        exp: 2,
      };

      await expect(service.verifyPayload(payload)).rejects.toThrow(
        UserNotFoundException,
      );
    });

    it('never resolves identity from a token without the expected issuer/audience', async () => {
      const { service, findOne } = createService();
      const claims: Array<Partial<{ iss: string; aud: string }>> = [
        { iss: 'attacker', aud: JWT_AUDIENCE },
        { iss: JWT_ISSUER, aud: 'attacker' },
        {},
      ];

      for (const partial of claims) {
        await expect(
          service.verifyPayload({ sub: String(userId), ...partial } as any),
        ).rejects.toThrow(UnauthorizedException);
      }
      expect(findOne).not.toHaveBeenCalled();
    });
  });

  /** Checks workspace priority against the tenant lifecycle flags used in production. */
  describe('resolveSigninTenant', () => {
    const account = { ...user, tenantId: 2, defaultTenantId: 3 };
    const ready = { initializedAt: '2026-01-01', seededAt: '2026-01-01' };
    const first = TenantModel.fromJson({ id: 1, ...ready });
    const initial = TenantModel.fromJson({ id: 2, ...ready });
    const defaultWorkspace = { id: 3, ...ready };

    /** Preserves a valid preference even when the membership was added last. */
    it('prefers a ready default over the initial and first ready workspaces', async () => {
      const { service, memberships } = createService();
      const preferred = TenantModel.fromJson(defaultWorkspace);
      memberships.orderBy.mockResolvedValue([
        { tenant: first },
        { tenant: initial },
        { tenant: preferred, role: 'member' },
      ]);

      await expect(service.resolveSigninTenant(account)).resolves.toBe(
        preferred,
      );
      expect(memberships.where).toHaveBeenCalledWith('userId', userId);
      expect(memberships.orderBy).toHaveBeenCalledWith('id', 'asc');
    });

    it.each([
      ['failed', TenantModel.fromJson({ ...defaultWorkspace, seededAt: null })],
      [
        'building',
        TenantModel.fromJson({ ...defaultWorkspace, buildJobId: 'job' }),
      ],
      [
        'inactive',
        TenantModel.fromJson({ ...defaultWorkspace, isInactive: true }),
      ],
      [
        'deleting',
        TenantModel.fromJson({ ...defaultWorkspace, isDeleting: true }),
      ],
      ['deleted', null],
      ['removed', undefined],
    ] as const)(
      'uses the ready initial workspace when the default is %s',
      /** Ignores stale preferences without losing the initial workspace priority. */
      async (_state, tenant) => {
        const { service, memberships } = createService();
        memberships.orderBy.mockResolvedValue([
          ...(tenant === undefined ? [] : [{ tenant }]),
          { tenant: first },
          { tenant: initial },
        ]);
        await expect(service.resolveSigninTenant(account)).resolves.toBe(
          initial,
        );
      },
    );

    /** Searches every membership before falling back to onboarding. */
    it('skips unfinished default and initial workspaces for the first ready membership', async () => {
      const { service, memberships } = createService();
      memberships.orderBy.mockResolvedValue([
        { tenant: TenantModel.fromJson({ id: 3 }) },
        { tenant: TenantModel.fromJson({ id: 2 }), role: 'owner' },
        { tenant: first, role: 'member' },
        { tenant: TenantModel.fromJson({ id: 4, ...ready }) },
      ]);
      await expect(service.resolveSigninTenant(account)).resolves.toBe(first);
    });

    it.each([null, 'building'])(
      'allows the first owner to continue setup with build job %s',
      /** Verifies sign-in can issue a token before the initial build completes. */
      async (buildJobId) => {
        const { service, memberships } = createService();
        const tenant = TenantModel.fromJson({
          id: 2,
          organizationId: 'new',
          buildJobId,
        });
        memberships.orderBy.mockResolvedValue([{ tenant, role: 'owner' }]);
        await expect(
          service.issueSigninResponse({ ...user, tenantId: 2 }),
        ).resolves.toMatchObject({
          accessToken: 'signed-token',
          organizationId: 'new',
          tenantId: 2,
        });
      },
    );

    it.each([
      ['inactive', TenantModel.fromJson({ id: 2, isInactive: true }), 'owner'],
      ['deleting', TenantModel.fromJson({ id: 2, isDeleting: true }), 'owner'],
      ['not owned', TenantModel.fromJson({ id: 2 }), 'member'],
      ['removed', undefined, undefined],
    ] as const)(
      'denies setup when the initial membership is %s',
      /** An unfinished secondary workspace cannot substitute for the signup workspace. */
      async (_state, tenant, role) => {
        const { service, memberships, jwtService, eventEmitter } =
          createService();
        memberships.orderBy.mockResolvedValue([
          ...(tenant ? [{ tenant, role }] : []),
          { tenant: TenantModel.fromJson({ id: 3 }), role: 'owner' },
        ]);
        await expect(service.issueSigninResponse(account)).rejects.toThrow(
          NoActiveWorkspaceException,
        );
        expect(eventEmitter.emitAsync).not.toHaveBeenCalled();
        expect(jwtService.sign).not.toHaveBeenCalled();
      },
    );
  });

  describe('signToken', () => {
    it('embeds the user id as sub with issuer/audience claims', () => {
      const { service, jwtService } = createService();

      service.signToken(user);

      expect(jwtService.sign).toHaveBeenCalledWith(
        { sub: String(userId) },
        {
          expiresIn: '1d',
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
        },
      );
    });

    it('extends the lifetime when rememberMe is set', () => {
      const { service, jwtService } = createService();

      service.signToken(user, true);

      expect(jwtService.sign).toHaveBeenCalledWith(
        { sub: String(userId) },
        expect.objectContaining({ expiresIn: '30d' }),
      );
    });
  });

  describe('issueSigninResponse', () => {
    it('denies token issuance when the account becomes inactive before completing sign-in', async () => {
      const { service, eventEmitter, jwtService } = createService();

      await expect(
        service.issueSigninResponse({ ...user, active: 0 }, false, 'mfa'),
      ).rejects.toThrow(UserInactiveException);
      expect(eventEmitter.emitAsync).not.toHaveBeenCalled();
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('emits the sign-in event with the resolved tenant and method', async () => {
      const { service, eventEmitter } = createService();
      const tenant = { id: 7, organizationId: 'org-7' } as any;

      jest.spyOn(service, 'resolveSigninTenant').mockResolvedValue(tenant);

      const response = await service.issueSigninResponse(user, true, 'google');

      expect(response).toEqual({
        accessToken: 'signed-token',
        organizationId: 'org-7',
        tenantId: 7,
        userId,
      });
      expect(eventEmitter.emitAsync).toHaveBeenCalledWith(events.auth.signIn, {
        user,
        tenant,
        method: 'google',
      });
    });
  });
});
