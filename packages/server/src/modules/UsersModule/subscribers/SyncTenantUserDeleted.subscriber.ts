import { events } from '@/common/events/events';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ITenantUserDeletedPayload } from '../Users.types';

@Injectable()
export class SyncTenantUserDeleteSubscriber {
  /** Receives the system user model for post-deletion account cleanup. */
  constructor(
    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,
  ) {}

  /**
   * Removes the system account after a workspace user who accepted their
   * invitation is deleted. The removal command cleans up pending accounts.
   * @param payload - The deletion event containing the removed workspace user.
   */
  @OnEvent(events.tenantUser.onDeleted)
  async syncSystemUserOnceUserDeleted({
    tenantUser,
  }: ITenantUserDeletedPayload) {
    if (!tenantUser.inviteAcceptedAt) {
      return;
    }
    await this.systemUserModel
      .query()
      .where('id', tenantUser.systemUserId)
      .delete();
  }
}
