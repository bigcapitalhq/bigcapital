import type { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import type { SystemUser } from '@/modules/System/models/SystemUser';
import type { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import type { UserInvite } from '../models/InviteUser.model';
import { ERRORS } from '../Users.constants';
import { DeleteUserService } from './DeleteUser.service';

describe('DeleteUserService', () => {
  const pendingUser = { id: 12, systemUserId: 42, isInviteAccepted: false };

  const createService = (tenantUser = pendingUser) => {
    const tenantTransaction = {};
    const systemTransaction = {};
    const commitTenantDeletion = jest.fn().mockResolvedValue(undefined);
    const commitSystemDeletion = jest.fn();
    const deleteTenantUser = jest.fn().mockResolvedValue(1);
    const deleteSystemUser = jest.fn().mockResolvedValue(1);
    const deleteInvites = jest.fn().mockResolvedValue(1);
    const filterInvites = jest.fn(() => ({ delete: deleteInvites }));
    const inviteQuery = jest.fn(() => ({ where: filterInvites }));
    const systemUserQuery = jest.fn(() => ({ deleteById: deleteSystemUser }));
    const emitAsync = jest.fn().mockResolvedValue([]);

    const tenantUserModel = {
      transaction: async (work: (trx: object) => Promise<unknown>) => {
        const result = await work(tenantTransaction);
        await commitTenantDeletion();
        return result;
      },
      query: () => ({
        findById: () => ({ forUpdate: async () => tenantUser }),
        deleteById: deleteTenantUser,
        select: () => ({ whereNotNull: async () => [{ id: tenantUser.id }] }),
      }),
    };
    const systemUserModel = {
      transaction: async (work: (trx: object) => Promise<unknown>) => {
        const result = await work(systemTransaction);
        commitSystemDeletion();
        return result;
      },
      query: systemUserQuery,
    };
    const service = new DeleteUserService(
      () => tenantUserModel as unknown as typeof TenantUser,
      systemUserModel as unknown as typeof SystemUser,
      { query: inviteQuery } as unknown as typeof UserInvite,
      { emitAsync } as unknown as EventEmitter2,
    );

    return {
      service,
      systemTransaction,
      commitTenantDeletion,
      commitSystemDeletion,
      deleteTenantUser,
      deleteSystemUser,
      deleteInvites,
      filterInvites,
      inviteQuery,
      systemUserQuery,
      emitAsync,
    };
  };

  it('revokes invitations for the pending user before deleting their placeholder account', async () => {
    const {
      service,
      systemTransaction,
      commitTenantDeletion,
      commitSystemDeletion,
      deleteTenantUser,
      deleteSystemUser,
      deleteInvites,
      filterInvites,
      inviteQuery,
      systemUserQuery,
      emitAsync,
    } = createService();

    await service.deleteUser(pendingUser.id);

    expect(deleteTenantUser).toHaveBeenCalledWith(pendingUser.id);
    expect(inviteQuery).toHaveBeenCalledWith(systemTransaction);
    expect(filterInvites).toHaveBeenCalledWith({
      userId: pendingUser.systemUserId,
    });
    expect(systemUserQuery).toHaveBeenCalledWith(systemTransaction);
    expect(deleteSystemUser).toHaveBeenCalledWith(pendingUser.systemUserId);
    expect(deleteInvites.mock.invocationCallOrder[0]).toBeLessThan(
      deleteSystemUser.mock.invocationCallOrder[0],
    );
    expect(deleteSystemUser.mock.invocationCallOrder[0]).toBeLessThan(
      commitTenantDeletion.mock.invocationCallOrder[0],
    );
    expect(commitTenantDeletion.mock.invocationCallOrder[0]).toBeLessThan(
      commitSystemDeletion.mock.invocationCallOrder[0],
    );
    expect(emitAsync).toHaveBeenCalledWith(events.tenantUser.onDeleted, {
      userId: pendingUser.id,
      tenantUser: pendingUser,
    });
  });

  it('fails the removal when invitation revocation fails', async () => {
    const {
      service,
      deleteInvites,
      deleteSystemUser,
      commitTenantDeletion,
      emitAsync,
    } = createService();
    const error = new Error('Invitation revocation failed');
    deleteInvites.mockRejectedValueOnce(error);

    await expect(service.deleteUser(pendingUser.id)).rejects.toBe(error);

    expect(deleteSystemUser).not.toHaveBeenCalled();
    expect(commitTenantDeletion).not.toHaveBeenCalled();
    expect(emitAsync).not.toHaveBeenCalled();
  });

  it('preserves the invitation when the tenant deletion fails to commit', async () => {
    const { service, commitTenantDeletion, commitSystemDeletion, emitAsync } =
      createService();
    const error = new Error('Tenant deletion failed to commit');
    commitTenantDeletion.mockRejectedValueOnce(error);

    await expect(service.deleteUser(pendingUser.id)).rejects.toBe(error);

    expect(commitSystemDeletion).not.toHaveBeenCalled();
    expect(emitAsync).not.toHaveBeenCalled();
  });

  it('protects the last accepted tenant user', async () => {
    const { service, deleteTenantUser, inviteQuery } = createService({
      ...pendingUser,
      isInviteAccepted: true,
    });

    await expect(service.deleteUser(pendingUser.id)).rejects.toMatchObject({
      errorType: ERRORS.CANNOT_DELETE_LAST_USER,
    });

    expect(deleteTenantUser).not.toHaveBeenCalled();
    expect(inviteQuery).not.toHaveBeenCalled();
  });
});
