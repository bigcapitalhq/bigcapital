import { AcceptInviteUserService } from './AcceptInviteUser.service';
import { ERRORS } from '../Users.constants';

describe('AcceptInviteUserService', () => {
  const trx = {} as any;
  const invite = {
    id: 1,
    token: 'invite-token',
    email: 'invitee@example.com',
    userId: 10,
    tenantId: 20,
    createdAt: new Date(),
  };
  const tenant = {
    id: 20,
    organizationId: 'org-1',
    metadata: { name: 'Acme' },
  } as any;

  const buildService = ({
    foundInvite = invite,
    foundTenant = tenant,
    systemUser = { id: 10 },
  }: {
    foundInvite?: typeof invite | null;
    foundTenant?: typeof tenant | null;
    systemUser?: { id: number } | null;
  } = {}) => {
    const inviteQuery = {
      modify: jest.fn().mockReturnThis(),
      forUpdate: jest.fn().mockReturnThis(),
      findOne: jest.fn().mockResolvedValue(foundInvite),
      where: jest.fn().mockReturnThis(),
      delete: jest.fn().mockResolvedValue(1),
    };
    const systemUserQuery = {
      updateAndFetchById: jest.fn().mockResolvedValue(systemUser),
    };
    const userTenantQuery = {
      insert: jest.fn().mockResolvedValue({}),
    };
    const tenantQuery = {
      findById: jest.fn().mockImplementation(() => {
        // `checkInvite` chains `.withGraphFetched()` on the result while
        // `acceptInvite` awaits `findById()` directly.
        const result = Promise.resolve(foundTenant) as any;
        result.withGraphFetched = jest.fn().mockResolvedValue(foundTenant);
        return result;
      }),
    };
    const userInviteModel = {
      query: jest.fn().mockReturnValue(inviteQuery),
    };
    const systemUserModel = {
      query: jest.fn().mockReturnValue(systemUserQuery),
    };
    const tenantModel = {
      query: jest.fn().mockReturnValue(tenantQuery),
    };
    const userTenantModel = {
      query: jest.fn().mockReturnValue(userTenantQuery),
    };
    const eventEmitter = {
      emitAsync: jest.fn().mockResolvedValue([]),
    };
    const cls = { set: jest.fn() };
    const systemKnex = {
      transaction: jest.fn(async (callback) => callback(trx)),
    };

    const service = new AcceptInviteUserService(
      systemUserModel as any,
      tenantModel as any,
      userTenantModel as any,
      userInviteModel as any,
      eventEmitter as any,
      cls as any,
      systemKnex as any,
    );

    return {
      service,
      inviteQuery,
      userTenantQuery,
      eventEmitter,
      cls,
      systemKnex,
    };
  };

  describe('checkInvite', () => {
    it('returns the invite details while the invite is valid', async () => {
      const { service } = buildService();

      const result = await service.checkInvite('invite-token');

      expect(result).toEqual({
        inviteToken: {
          email: invite.email,
          token: invite.token,
          createdAt: invite.createdAt,
        },
        orgName: 'Acme',
      });
    });

    it('rejects when the invite token is missing or expired', async () => {
      const { service } = buildService({ foundInvite: null });

      await expect(service.checkInvite('invite-token')).rejects.toMatchObject({
        errorType: ERRORS.INVITE_TOKEN_INVALID,
      });
    });

    it('rejects when the tenant no longer exists', async () => {
      const { service } = buildService({ foundTenant: null });

      await expect(service.checkInvite('invite-token')).rejects.toMatchObject({
        errorType: ERRORS.INVITE_TOKEN_INVALID,
      });
    });
  });

  describe('acceptInvite', () => {
    const inviteUserDTO = {
      firstName: 'John',
      lastName: 'Doe',
      password: 'StrongPassword123!',
    };

    it.each([
      'invitee@mailinator.com',
      'invitee@mailinator.com,other@example.org',
    ])(
      'rejects a legacy invitation to %s at both check and acceptance',
      /** Prevents previously issued public-inbox tokens from granting membership. */
      async (email) => {
        const { service, userTenantQuery, eventEmitter } = buildService({
          foundInvite: { ...invite, email },
        });
        const invalid = { errorType: ERRORS.INVITE_TOKEN_INVALID };
        await expect(service.checkInvite(invite.token)).rejects.toMatchObject(
          invalid,
        );
        await expect(
          service.acceptInvite(invite.token, inviteUserDTO),
        ).rejects.toMatchObject(invalid);
        expect(userTenantQuery.insert).not.toHaveBeenCalled();
        expect(eventEmitter.emitAsync).not.toHaveBeenCalled();
      },
    );

    it('locks the invite row and links the user to the tenant', async () => {
      const { service, inviteQuery, userTenantQuery, eventEmitter } =
        buildService();

      await service.acceptInvite('invite-token', inviteUserDTO);

      expect(inviteQuery.forUpdate).toHaveBeenCalledTimes(1);
      expect(userTenantQuery.insert).toHaveBeenCalledWith({
        userId: 10,
        tenantId: 20,
        role: 'member',
      });
      expect(eventEmitter.emitAsync).toHaveBeenCalledTimes(1);
    });

    it('rejects when the system user no longer exists', async () => {
      const { service, userTenantQuery } = buildService({ systemUser: null });

      await expect(
        service.acceptInvite('invite-token', inviteUserDTO),
      ).rejects.toMatchObject({
        errorType: ERRORS.INVITE_TOKEN_INVALID,
      });
      expect(userTenantQuery.insert).not.toHaveBeenCalled();
    });
  });
});
