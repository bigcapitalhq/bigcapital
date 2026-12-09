import { UnauthorizedException } from '@nestjs/common';
import { events } from '@/common/events/events';
import { AuthSigninService } from './AuthSignin.service';
import { JWT_ISSUER, JWT_AUDIENCE } from '../Auth.constants';
import { UserNotFoundException } from '../exceptions/UserNotFound.exception';

describe('AuthSigninService token claims', () => {
  const userId = 42;
  const user = { id: userId, email: 'owner@corp.com' } as any;

  const createService = (foundUser: any = user) => {
    const findOne = jest.fn().mockImplementation(() => {
      const result = Promise.resolve(foundUser);
      (result as any).throwIfNotFound = () => result;
      return result;
    });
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
