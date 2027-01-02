import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { AttachmentAction } from '@/modules/Attachments/Attachments.types';
import { getAuthApiKey } from '@/modules/Auth/Auth.utils';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { getAbilityForRole } from '@/modules/Roles/TenantAbilities';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import { DocumentInbox } from './models/DocumentInbox';

export interface InboxOwner {
  membershipId: number;
  organizationId: string;
  userId: number;
  email: string;
  inbox?: DocumentInbox;
}

/** Validates active membership and fresh attachment permissions for both HTTP requests and jobs. */
@Injectable()
export class InboxAccess implements CanActivate {
  /** Resolve routes in the system database before binding private tenant models. */
  constructor(
    private readonly cls: ClsService,
    @Inject(DocumentInbox.name) private readonly inboxes: typeof DocumentInbox,
    @Inject(UserTenant.name) private readonly memberships: typeof UserTenant,
    @Inject(TenantModel.name) private readonly tenants: typeof TenantModel,
    @Inject(TenantUser.name)
    private readonly users: TenantModelProxy<typeof TenantUser>,
  ) {}

  /** Only a signed-in person may access the personal inbox, including its item counts. */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = this.cls.get<number>('userId');
    const organizationId = this.cls.get<string>('organizationId');
    if (
      !userId ||
      !organizationId ||
      getAuthApiKey(request.headers.authorization || '')
    )
      return false;
    const member = (await this.memberships
      .query()
      .where({ userId })
      .whereIn(
        'tenantId',
        this.tenants.query().select('id').where({ organizationId }),
      )
      .withGraphFetched('[user,tenant]')
      .first()) as DocumentInbox['membership'];
    if (!this.active(member) || !(await this.canFile(userId))) return false;
    const inbox = await this.inboxes
      .query()
      .findOne({ membershipId: member.id });
    this.cls.set('inboxOwner', this.owner(member, inbox));
    return true;
  }

  /** Return only the identity checked by this request's guard. */
  current(): InboxOwner {
    const owner = this.cls.get<InboxOwner>('inboxOwner');
    if (!owner) throw new ForbiddenException();
    return owner;
  }

  /** Require an existing inbox for all operations on received files. */
  currentInbox(): DocumentInbox {
    const inbox = this.current().inbox;
    if (!inbox) throw new NotFoundException('Inbox not found.');
    return inbox;
  }

  /** Never trust a sender address, a request tenant header, or a default workspace to select a database. */
  async resolve(
    selector: { alias: string } | { id: number },
  ): Promise<InboxOwner | undefined> {
    const inbox = await this.inboxes
      .query()
      .findOne(selector)
      .withGraphFetched('membership.[user,tenant]');
    if (!this.active(inbox?.membership)) return;
    return this.owner(inbox.membership, inbox);
  }

  /** Enter an isolated context before resolving any tenant-bound provider. */
  async inWorkspace<T>(
    organizationId: string,
    work: () => Promise<T>,
  ): Promise<T> {
    return this.cls.runWith(
      {},
      /** Bind all tenant proxies to the selected workspace. */
      async () => {
        this.cls.set('organizationId', organizationId);
        await this.cls.resolveProxyProviders();
        return work();
      },
    );
  }

  /** Re-read the role so queued work cannot keep permissions that were revoked. */
  async canFile(userId: number, trx?: Knex.Transaction): Promise<boolean> {
    const user = await this.users()
      .query(trx)
      .findOne({ systemUserId: userId, active: true })
      .withGraphFetched('role.permissions');
    if (!user?.role) return false;
    const ability = getAbilityForRole(user.role);
    return (
      ability.can(AttachmentAction.View, AbilitySubject.Attachment) &&
      ability.can(AttachmentAction.Create, AbilitySubject.Attachment)
    );
  }

  /** Reject inactive accounts and unavailable or deleting workspaces. */
  private active(member: DocumentInbox['membership']): boolean {
    return Boolean(
      member?.user?.active &&
        member.user.verified &&
        member.tenant?.isReady &&
        member.tenant.isActive,
    );
  }

  /** Keep credentials and full membership records out of every response and queue payload. */
  private owner(
    member: DocumentInbox['membership'],
    inbox?: DocumentInbox,
  ): InboxOwner {
    return {
      membershipId: member.id,
      userId: member.userId,
      email: member.user.email.trim().toLowerCase(),
      organizationId: member.tenant.organizationId,
      inbox,
    };
  }
}
