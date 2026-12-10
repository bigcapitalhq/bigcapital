import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Inject, Injectable } from '@nestjs/common';
import {
  IUserInvitedEventPayload,
  IUserInviteResendEventPayload,
  IUserInviteTenantSyncedEventPayload,
} from '../Users.types';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import { UserInvite } from '../models/InviteUser.model';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

@Injectable()
export class SyncSystemSendInviteSubscriber {
  /** Wires invite persistence in both databases and the current workspace context. */
  constructor(
    @Inject(TenantUser.name)
    private readonly tenantUserModel: TenantModelProxy<typeof TenantUser>,

    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    @Inject(UserInvite.name)
    private readonly inviteModel: typeof UserInvite,
    private readonly eventEmitter: EventEmitter2,
    private readonly tenancyContext: TenancyContext,
  ) {}

  /**
   * Creates a placeholder account and token for the current workspace, links
   * the account to the workspace user, and emits the event used to queue the email.
   * @param payload - The new token, the invitee, and the user who invited them.
   */
  @OnEvent(events.inviteUser.sendInvite)
  async syncSendInviteSystem({
    inviteToken,
    user,
    invitingUser,
  }: IUserInvitedEventPayload) {
    const { id: tenantId } = await this.tenancyContext.getTenant();

    // Creates a new system user.
    const systemUser = await this.systemUserModel.query().insert({
      email: user.email,
      active: user.active,
      tenantId,

      // Email should be verified since the user got the invite token through email.
      verified: true,
    });
    // Creates a invite user token.
    const invite = await this.inviteModel.query().insert({
      email: user.email,
      tenantId,
      userId: systemUser.id,
      token: inviteToken,
    });
    // Links the tenant user with created system user.
    await this.tenantUserModel().query().findById(user.id).patch({
      systemUserId: systemUser.id,
    });
    // Triggers `onUserSendInviteTenantSynced` event.
    await this.eventEmitter.emitAsync(
      events.inviteUser.sendInviteTenantSynced,
      {
        invite,
        user,
        invitingUser,
      } as IUserInviteTenantSyncedEventPayload,
    );
  }

  /**
   * Replaces the existing invite tokens for the account in the current workspace
   * with a new token for the resend.
   * @param payload - The replacement token and the invited workspace user.
   */
  @OnEvent(events.inviteUser.resendInvite)
  async syncResendInviteSystemUser({
    inviteToken,
    user,
  }: IUserInviteResendEventPayload) {
    const { id: tenantId } = await this.tenancyContext.getTenant();

    // Clear all invite tokens of the given user id.
    await this.clearInviteTokensByUserId(tenantId, user.systemUserId);

    const _invite = await this.inviteModel.query().insert({
      email: user.email,
      tenantId,
      userId: user.systemUserId,
      token: inviteToken,
    });
  }

  /**
   * Revokes an account's existing tokens for a specific workspace before a resend.
   * @param tenantId - The workspace's ID in the system database.
   * @param userId - The invited account's ID in the system database.
   */
  private clearInviteTokensByUserId = async (
    tenantId: number,
    userId: number,
  ) => {
    await this.inviteModel
      .query()
      .where({
        userId,
        tenantId,
      })
      .delete();
  };
}
