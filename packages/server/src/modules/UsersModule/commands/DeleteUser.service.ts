import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable } from '@nestjs/common';
import { Transaction } from 'objection';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import { ITenantUserDeletedPayload } from '../Users.types';
import { events } from '@/common/events/events';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from '../Users.constants';
import { UserInvite } from '../models/InviteUser.model';

@Injectable()
export class DeleteUserService {
  /** Wires the models for both databases and the emitter for deletion events. */
  constructor(
    @Inject(TenantUser.name)
    private readonly tenantUserModel: TenantModelProxy<typeof TenantUser>,
    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,
    @Inject(UserInvite.name)
    private readonly userInviteModel: typeof UserInvite,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Removes a user from the current workspace and revokes any pending
   * invitation before emitting the deletion event.
   * @param userId - The user's ID in the workspace database.
   * @throws {ServiceError} If the user is missing or is the last user who accepted an invitation.
   */
  async deleteUser(userId: number): Promise<void> {
    const tenantUserModel = this.tenantUserModel();
    // Acquire connections in the same order as invite acceptance.
    const tenantUser = await this.systemUserModel.transaction((systemTrx) =>
      tenantUserModel.transaction(async (tenantTrx) => {
        const user = await tenantUserModel
          .query(tenantTrx)
          .findById(userId)
          .forUpdate();

        if (!user) {
          throw new ServiceError(ERRORS.USER_NOT_FOUND);
        }
        if (user.isInviteAccepted) {
          await this.validateNotLastUserDelete(tenantTrx);
        }
        await tenantUserModel.query(tenantTrx).deleteById(userId);

        if (!user.isInviteAccepted && user.systemUserId != null) {
          await this.deletePendingInvite(user.systemUserId, systemTrx);
        }
        return user;
      }),
    );

    // Triggers `onTenantUserDeleted` event.
    await this.eventEmitter.emitAsync(events.tenantUser.onDeleted, {
      userId,
      tenantUser,
    } as ITenantUserDeletedPayload);
  }

  /**
   * Deletes the pending account's tokens and placeholder account in the same
   * transaction. The tokens must go first because they reference the account.
   * @param systemUserId - The placeholder account's ID in the system database.
   * @param trx - The system database transaction for the removal.
   */
  private async deletePendingInvite(
    systemUserId: number,
    trx: Transaction,
  ): Promise<void> {
    await this.userInviteModel
      .query(trx)
      .where({ userId: systemUserId })
      .delete();
    await this.systemUserModel.query(trx).deleteById(systemUserId);
  }

  /**
   * Ensures the workspace will retain a user who has accepted their invitation.
   * @param trx - The workspace database transaction for the removal.
   * @throws {ServiceError} If only one accepted user remains before deletion.
   */
  private async validateNotLastUserDelete(trx: Transaction) {
    const inviteAcceptedUsers = await this.tenantUserModel()
      .query(trx)
      .select(['id'])
      .whereNotNull('invite_accepted_at');

    if (inviteAcceptedUsers.length === 1) {
      throw new ServiceError(ERRORS.CANNOT_DELETE_LAST_USER);
    }
  }
}
