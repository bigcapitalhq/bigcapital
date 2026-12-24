import { UnauthorizedException } from '@nestjs/common';
import { events } from '@/common/events/events';
import { AuthSigninService } from './AuthSignin.service';
import { ERRORS, JWT_ISSUER, JWT_AUDIENCE } from '../Auth.constants';
import { InvalidEmailPasswordException } from '../exceptions/InvalidEmailPassword.exception';
import { UserInactiveException } from '../exceptions/UserInactive.exception';
import { UserNotFoundException } from '../exceptions/UserNotFound.exception';

describe('AuthSigninService', () => {
  const userId = 42;
  const user = { id: userId, email: 'owner@corp.com', active: true } as any;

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
      {} as any,
      jwtService,
      clsService,
      eventEmitter,
    );
    return { service, findOne, clsService, jwtService, eventEmitter };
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
