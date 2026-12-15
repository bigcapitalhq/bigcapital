import { NotFoundException } from '@nestjs/common';
import { events } from '@/common/events/events';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { SetDefaultWorkspaceService } from './SetDefaultWorkspace.service';

const ready = {
  id: 9,
  initializedAt: '2026-01-01',
  seededAt: '2026-01-01',
};

/** Stubs the workspace, membership and preference queries for one user. */
function setup(tenant: TenantModel | undefined, isMember = true) {
  const tenants = {
    query: jest.fn().mockReturnValue({
      where: jest.fn().mockReturnThis(),
      first: jest.fn().mockResolvedValue(tenant),
    }),
  };
  const memberships = {
    query: jest.fn().mockReturnValue({
      where: jest.fn().mockReturnThis(),
      first: jest
        .fn()
        .mockResolvedValue(isMember ? { tenantId: 9 } : undefined),
    }),
  };
  const patch = jest.fn();
  const users = {
    query: jest
      .fn()
      .mockReturnValue({ where: jest.fn().mockReturnThis(), patch }),
  };
  const emitter = { emitAsync: jest.fn() };
  const service = new SetDefaultWorkspaceService(
    memberships as never,
    users as never,
    tenants as never,
    emitter as never,
  );
  return { service, patch, emitter };
}

/** Checks that only usable workspaces can become the sign-in default. */
describe('SetDefaultWorkspaceService', () => {
  it.each([
    ['unfinished', TenantModel.fromJson({ id: 9 }), true],
    ['failed', TenantModel.fromJson({ ...ready, seededAt: null }), true],
    ['building', TenantModel.fromJson({ ...ready, buildJobId: 'job' }), true],
    ['inactive', TenantModel.fromJson({ ...ready, isInactive: true }), true],
    ['deleting', TenantModel.fromJson({ ...ready, isDeleting: true }), true],
    ['deleted', undefined, false],
    ['removed membership', TenantModel.fromJson(ready), false],
  ] as const)(
    'leaves the saved default untouched for %s',
    /** Verifies that a rejected preference produces no write or event. */
    async (_state, tenant, isMember) => {
      const { service, patch, emitter } = setup(tenant, isMember);
      await expect(service.setDefaultWorkspace(5, 'target')).rejects.toThrow(
        NotFoundException,
      );
      expect(patch).not.toHaveBeenCalled();
      expect(emitter.emitAsync).not.toHaveBeenCalled();
    },
  );

  /** Confirms the saved preference and the event refer to the same workspace. */
  it('saves a ready workspace and emits the default change', async () => {
    const { service, patch, emitter } = setup(TenantModel.fromJson(ready));
    await service.setDefaultWorkspace(5, 'target');
    expect(patch).toHaveBeenCalledWith({ defaultTenantId: 9 });
    expect(emitter.emitAsync).toHaveBeenCalledWith(
      events.workspace.setDefault,
      {
        tenantId: 9,
        organizationId: 'target',
        userId: 5,
      },
    );
  });
});
