import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ClsService } from 'nestjs-cls';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { UsersController } from '../Users.controller';
import { UserActivationGuard } from './UserActivation.guard';

describe('UserActivationGuard', () => {
  const findOne = jest.fn();
  const guard = new UserActivationGuard(
    { get: jest.fn().mockReturnValue(42) } as unknown as ClsService,
    {
      getTenant: jest.fn().mockResolvedValue({ id: 7 }),
    } as unknown as TenancyContext,
    { query: jest.fn(() => ({ findOne })) } as unknown as typeof UserTenant,
  );

  it('allows the owner of the current workspace', async () => {
    findOne.mockResolvedValue({ role: 'owner' });

    await expect(guard.canActivate()).resolves.toBe(true);
    expect(findOne).toHaveBeenCalledWith({ userId: 42, tenantId: 7 });
  });

  it.each([{ role: 'member' }, undefined])(
    'forbids changes without an owner membership (%j)',
    async (membership) => {
      findOne.mockResolvedValue(membership);

      await expect(guard.canActivate()).rejects.toThrow(ForbiddenException);
    },
  );

  it.each(['activateUser', 'inactivateUser'] as const)(
    'guards the %s endpoint',
    (method) => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        UsersController.prototype[method],
      );

      expect(guards).toContain(UserActivationGuard);
    },
  );
});
