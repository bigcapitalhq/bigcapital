import { events } from '@/common/events/events';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import { ITenantUserDeletedPayload } from '../Users.types';
import { UserInvite } from '../models/InviteUser.model';
import { SystemKnexConnection } from '@/modules/System/SystemDB/SystemDB.constants';

@Injectable()
export class SyncTenantUserDeleteSubscriber {
  constructor(
    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    @Inject(UserInvite.name)
    private readonly userInviteModel: typeof UserInvite,

    @Inject(SystemKnexConnection)
    private readonly systemKnex: Knex,
  ) {}

  /**
   * Deletes the system user once tenant user be deleted.
   * The pending invite tokens are revoked in the same transaction so a
   * removed invitee can never accept their invitation afterwards.
   * @param {ITenantUserDeletedPayload} payload -
   */
  @OnEvent(events.tenantUser.onDeleted)
  async syncSystemUserOnceUserDeleted({
    tenantUser,
  }: ITenantUserDeletedPayload) {
    const systemUserId = tenantUser.systemUserId;

    if (!systemUserId) {
      return;
    }
    await this.systemKnex.transaction(async (trx) => {
      // Revoke all pending invite tokens of the deleted user.
      await this.userInviteModel
        .query(trx)
        .where('userId', systemUserId)
        .delete();

      // Delete the system user.
      await this.systemUserModel.query(trx).where('id', systemUserId).delete();
    });
  }
}
