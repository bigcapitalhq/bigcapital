import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import { UserInvite } from '../models/InviteUser.model';
import { ERRORS } from '../Users.constants';
import { AcceptInviteUserService } from './AcceptInviteUser.service';

jest.mock('@/modules/Auth/Auth.utils', () => ({
  hashPassword: jest.fn().mockResolvedValue('hashed-password'),
}));

describe('AcceptInviteUserService', () => {
  const invite = {
    token: 'test-invite',
    userId: 12,
    tenantId: 7,
    email: 'invitee@example.com',
    createdAt: new Date('2026-12-10T00:00:00Z'),
  };
  const tenant = {
    organizationId: 'inviting-org',
    metadata: { name: 'Invite Workspace' },
  };

  function setup() {
    const cls = new ClsService(new AsyncLocalStorage());
    const trx = {} as Knex.Transaction;
    const systemUserQuery = jest.fn();
    const membershipQuery = jest.fn();
    const inviteQuery = Object.assign(Promise.resolve(invite), {
      forUpdate: jest.fn(),
    });
    const tenantUserLookup = jest.fn().mockResolvedValue(undefined);
    const tenantQuery = Object.assign(Promise.resolve(tenant), {
      withGraphFetched: jest.fn(),
    });
    const tenantUserModel = () => ({
      query: () => ({
        whereNull: () => ({ findOne: tenantUserLookup }),
      }),
    });
    const service = new AcceptInviteUserService(
      { query: systemUserQuery } as unknown as typeof SystemUser,
      {
        query: () => ({ findById: () => tenantQuery }),
      } as unknown as typeof TenantModel,
      { query: membershipQuery } as unknown as typeof UserTenant,
      {
        query: () => ({ modify: () => ({ findOne: () => inviteQuery }) }),
      } as unknown as typeof UserInvite,
      tenantUserModel as unknown as () => typeof TenantUser,
      new EventEmitter2(),
      cls,
      {
        transaction: (
          work: (transaction: Knex.Transaction) => Promise<unknown>,
        ) => work(trx),
      } as unknown as Knex,
    );

    return {
      service,
      cls,
      inviteQuery,
      tenantUserLookup,
      systemUserQuery,
      membershipQuery,
    };
  }

  it('checks the pending user in the workspace recorded on the invitation', async () => {
    const { service, cls, tenantUserLookup } = setup();
    tenantUserLookup.mockImplementation(async () => {
      expect(cls.get('organizationId')).toBe(tenant.organizationId);
      return { id: 34 };
    });

    await cls.run(async () => {
      cls.set('organizationId', 'request-org');
      await expect(service.checkInvite(invite.token)).resolves.toMatchObject({
        inviteToken: { email: invite.email },
        orgName: tenant.metadata.name,
      });
      expect(cls.get('organizationId')).toBe('request-org');
    });
    expect(tenantUserLookup).toHaveBeenCalledWith({
      systemUserId: invite.userId,
    });
  });

  it('requires a pending tenant user to validate an invitation', async () => {
    const { service } = setup();

    await expect(service.checkInvite(invite.token)).rejects.toMatchObject({
      errorType: ERRORS.INVITE_TOKEN_INVALID,
    });
  });

  it('requires a pending tenant user before writing account or membership changes', async () => {
    const { service, inviteQuery, systemUserQuery, membershipQuery } = setup();

    await expect(
      service.acceptInvite(invite.token, {
        firstName: 'Example',
        lastName: 'User',
        password: 'TestPassword123!',
      }),
    ).rejects.toMatchObject({ errorType: ERRORS.INVITE_TOKEN_INVALID });
    expect(inviteQuery.forUpdate).toHaveBeenCalledTimes(1);
    expect(systemUserQuery).not.toHaveBeenCalled();
    expect(membershipQuery).not.toHaveBeenCalled();
  });
});
