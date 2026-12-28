import { EventEmitter2 } from '@nestjs/event-emitter';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { SyncSystemSendInviteSubscriber } from './SyncSystemSendInvite.subscriber';

/**
 * Creates the subscriber for an inviter who signed up with organization 1 and
 * is currently working in organization 2.
 */
function createSubscriber() {
  const tenancy = {
    getSystemUser: jest.fn().mockResolvedValue({ id: 10, tenantId: 1 }),
    getTenant: jest.fn().mockResolvedValue({ id: 2 }),
  } as unknown as TenancyContext;

  const tenantUsers = {
    findById: jest.fn().mockReturnValue({ patch: jest.fn() }),
  };
  const tenantUserModel = jest.fn().mockReturnValue({
    query: jest.fn().mockReturnValue(tenantUsers),
  });
  const systemUsers = { insert: jest.fn().mockResolvedValue({ id: 20 }) };
  const deleteTokens = jest.fn();
  const invites = {
    insert: jest.fn(),
    where: jest.fn().mockReturnValue({ delete: deleteTokens }),
  };
  const subscriber = new SyncSystemSendInviteSubscriber(
    tenantUserModel,
    { query: jest.fn().mockReturnValue(systemUsers) } as any,
    { query: jest.fn().mockReturnValue(invites) } as any,
    new EventEmitter2(),
    tenancy,
  );
  return { subscriber, systemUsers, invites, deleteTokens };
}

describe('SyncSystemSendInviteSubscriber', () => {
  const user = { id: 5, email: 'teammate@example.com', active: true };

  it('invites into the current organization', async () => {
    const { subscriber, systemUsers, invites } = createSubscriber();

    await subscriber.syncSendInviteSystem({
      inviteToken: 'token',
      user,
      invitingUser: {},
    } as any);

    expect(systemUsers.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 2 }),
    );
    expect(invites.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 2, userId: 20 }),
    );
  });

  it('replaces the invite token within the current organization on resend', async () => {
    const { subscriber, invites, deleteTokens } = createSubscriber();

    await subscriber.syncResendInviteSystemUser({
      inviteToken: 'new-token',
      user: { ...user, systemUserId: 20 },
    } as any);

    // Every earlier token of the invitee goes, whichever organization it names.
    expect(invites.where).toHaveBeenCalledWith({ userId: 20 });
    expect(deleteTokens).toHaveBeenCalled();
    expect(invites.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 2, userId: 20, token: 'new-token' }),
    );
  });
});
