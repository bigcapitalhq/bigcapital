import { Inject, Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClsService } from 'nestjs-cls';
import { Knex } from 'knex';
import {
  IAcceptInviteEventPayload,
  ICheckInviteEventPayload,
} from '../Users.types';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { events } from '@/common/events/events';
import { hashPassword } from '@/modules/Auth/Auth.utils';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { SystemKnexConnection } from '@/modules/System/SystemDB/SystemDB.constants';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from '../Users.constants';
import { UserInvite } from '../models/InviteUser.model';
import { InviteUserDto } from '../dtos/InviteUser.dto';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';

interface InviteAcceptResponseDto {
  inviteToken: { email: string; token: string; createdAt: Date };
  orgName: string;
}

@Injectable()
export class AcceptInviteUserService {
  /** Wires the models for invitation and membership records to the workspace context. */
  constructor(
    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    @Inject(TenantModel.name)
    private readonly tenantModel: typeof TenantModel,

    @Inject(UserTenant.name)
    private readonly userTenantModel: typeof UserTenant,

    @Inject(UserInvite.name)
    private readonly userInviteModel: typeof UserInvite,

    @Inject(TenantUser.name)
    private readonly tenantUserModel: TenantModelProxy<typeof TenantUser>,

    private readonly eventEmitter: EventEmitter2,
    private readonly cls: ClsService,
    @Inject(SystemKnexConnection)
    private readonly systemKnex: Knex,
  ) {}

  /**
   * Finalizes the invited account, creates its workspace membership, and consumes
   * its invite tokens in one system database transaction. Emits the acceptance
   * event after commit so subscribers can update the workspace user.
   * @param token - The token from the invitation link.
   * @param inviteUserDTO - The invitee's name and chosen password.
   * @throws {ServiceError} If the invitation is invalid, expired, or no longer pending.
   */
  public async acceptInvite(
    token: string,
    inviteUserDTO: InviteUserDto,
  ): Promise<void> {
    // Hash the given password.
    const hashedPassword = await hashPassword(inviteUserDTO.password);

    // Accept the invite under a single system-database transaction.
    const { systemUser, tenant, inviteToken } =
      await this.systemKnex.transaction(async (trx) => {
        const { inviteToken, tenant } = await this.getPendingInvite(token, trx);

        // Sets the invited user details after invite accepting.
        const systemUser = await this.systemUserModel
          .query(trx)
          .updateAndFetchById(inviteToken.userId, {
            ...inviteUserDTO,
            inviteAcceptedAt: moment().format('YYYY-MM-DD'),
            password: hashedPassword,
          });
        // Clear invite token by the given user id.
        await this.clearInviteTokensByUserId(inviteToken.userId, trx);

        // Link the invited user to the tenant as a member so they can sign in.
        await this.userTenantModel.query(trx).insert({
          userId: systemUser.id,
          tenantId: inviteToken.tenantId,
          role: 'member',
        });
        return { systemUser, tenant, inviteToken };
      });
    // Set CLS values for tenant context before triggering sync events.
    this.cls.set('userId', systemUser.id);
    this.cls.set('organizationId', tenant.organizationId);

    // Triggers `onUserAcceptInvite` event.
    await this.eventEmitter.emitAsync(events.inviteUser.acceptInvite, {
      inviteToken,
      user: systemUser,
      inviteUserDTO,
    } as IAcceptInviteEventPayload);
  }

  /**
   * Validates a pending invitation and returns the invite details and workspace
   * name for the acceptance form.
   * @param token - The token from the invitation link.
   * @throws {ServiceError} If the invitation is invalid, expired, or no longer pending.
   */
  public async checkInvite(token: string): Promise<InviteAcceptResponseDto> {
    const { inviteToken, tenant } = await this.getPendingInvite(token);

    // Triggers `onUserCheckInvite` event.
    await this.eventEmitter.emitAsync(events.inviteUser.checkInvite, {
      inviteToken,
      tenant,
    } as ICheckInviteEventPayload);

    // Explicitly convert to plain object to ensure all fields are serialized
    const result = {
      inviteToken: {
        email: inviteToken.email,
        token: inviteToken.token,
        createdAt: inviteToken.createdAt,
      },
      orgName: tenant.metadata.name,
    };
    return result;
  }

  /**
   * Finds an unexpired token whose linked user is still pending in the workspace
   * recorded on the invitation. Locks the token during acceptance to coordinate
   * with revocation.
   * @param token - The token from the invitation link.
   * @param trx - The system database transaction used when accepting the invitation.
   * @throws {ServiceError} If the token, workspace, or pending user cannot be found.
   */
  private async getPendingInvite(token: string, trx?: Knex.Transaction) {
    const inviteQuery = this.userInviteModel
      .query(trx)
      .modify('notExpired')
      .findOne('token', token);

    if (trx) {
      inviteQuery.forUpdate();
    }
    const inviteToken = await inviteQuery;
    if (inviteToken?.userId == null || inviteToken.tenantId == null) {
      throw new ServiceError(ERRORS.INVITE_TOKEN_INVALID);
    }

    const tenantQuery = this.tenantModel
      .query(trx)
      .findById(inviteToken.tenantId);
    if (!trx) {
      tenantQuery.withGraphFetched('metadata');
    }
    const tenant = await tenantQuery;
    if (!tenant) {
      throw new ServiceError(ERRORS.INVITE_TOKEN_INVALID);
    }

    const pendingUser = await this.cls.run(
      { ifNested: 'inherit' },
      async () => {
        this.cls.set('organizationId', tenant.organizationId);
        return this.tenantUserModel()
          .query()
          .whereNull('inviteAcceptedAt')
          .findOne({ systemUserId: inviteToken.userId });
      },
    );
    if (!pendingUser) {
      throw new ServiceError(ERRORS.INVITE_TOKEN_INVALID);
    }

    return { inviteToken, tenant };
  }

  /**
   * Checks whether a phone number is available for a system user.
   * @param phoneNumber - The phone number to check in the system database.
   * @throws {ServiceError} If the number is already assigned to a system user.
   */
  private validateUserPhoneNumberNotExists = async (
    phoneNumber: string,
  ): Promise<void> => {
    const foundUser = await SystemUser.query().findOne({ phoneNumber });

    if (foundUser) {
      throw new ServiceError(ERRORS.PHONE_NUMBER_EXISTS);
    }
  };

  /**
   * Removes all invitation tokens tied to the system account after acceptance.
   * @param userId - The invited account's ID in the system database.
   * @param trx - The system database transaction that saves the accepted account.
   */
  private clearInviteTokensByUserId = async (
    userId: number,
    trx?: Knex.Transaction,
  ) => {
    await this.userInviteModel.query(trx).where('user_id', userId).delete();
  };
}
