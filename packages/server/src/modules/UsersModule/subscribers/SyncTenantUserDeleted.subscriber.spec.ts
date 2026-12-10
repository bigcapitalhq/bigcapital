import { SyncTenantUserDeleteSubscriber } from './SyncTenantUserDeleted.subscriber';

describe('SyncTenantUserDeleteSubscriber', () => {
  const systemUserId = 10;
  const trx = { id: 'trx' } as any;

  const buildSubscriber = ({
    systemUserId: tenantUserSystemUserId = systemUserId,
  }: { systemUserId?: number | null } = {}) => {
    const inviteQuery = {
      where: jest.fn().mockReturnThis(),
      delete: jest.fn().mockResolvedValue(1),
    };
    const systemUserQuery = {
      where: jest.fn().mockReturnThis(),
      delete: jest.fn().mockResolvedValue(1),
    };
    const userInviteModel = {
      query: jest.fn().mockReturnValue(inviteQuery),
    };
    const systemUserModel = {
      query: jest.fn().mockReturnValue(systemUserQuery),
    };
    const systemKnex = {
      transaction: jest.fn(async (callback) => callback(trx)),
    };
    const subscriber = new SyncTenantUserDeleteSubscriber(
      systemUserModel as any,
      userInviteModel as any,
      systemKnex as any,
    );
    const payload = {
      userId: 1,
      tenantUser: { systemUserId: tenantUserSystemUserId } as any,
    };
    return {
      subscriber,
      payload,
      inviteQuery,
      systemUserQuery,
      userInviteModel,
      systemUserModel,
      systemKnex,
    };
  };

  it('revokes the pending invites and deletes the system user in one transaction', async () => {
    const {
      subscriber,
      payload,
      inviteQuery,
      systemUserQuery,
      userInviteModel,
      systemUserModel,
      systemKnex,
    } = buildSubscriber();

    await subscriber.syncSystemUserOnceUserDeleted(payload as any);

    expect(systemKnex.transaction).toHaveBeenCalledTimes(1);
    expect(userInviteModel.query).toHaveBeenCalledWith(trx);
    expect(inviteQuery.where).toHaveBeenCalledWith('userId', systemUserId);
    expect(inviteQuery.delete).toHaveBeenCalledTimes(1);
    expect(systemUserModel.query).toHaveBeenCalledWith(trx);
    expect(systemUserQuery.where).toHaveBeenCalledWith('id', systemUserId);
    expect(systemUserQuery.delete).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the tenant user has no linked system user', async () => {
    const { subscriber, payload, systemKnex } = buildSubscriber({
      systemUserId: null,
    });

    await subscriber.syncSystemUserOnceUserDeleted(payload as any);

    expect(systemKnex.transaction).not.toHaveBeenCalled();
  });
});
