import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SetDefaultWorkspaceService } from './SetDefaultWorkspace.service';

describe('SetDefaultWorkspaceService', () => {
  /** Builds a `SetDefaultWorkspaceService` instance with mocked Objection models. */
  const makeService = (options: {
    tenant: { id: number; isActive: boolean; isReady: boolean } | null;
    membership: { id: number } | null;
  }) => {
    const patch = jest.fn().mockResolvedValue(1);
    const emitAsync = jest.fn().mockResolvedValue([]);

    const tenantModel = {
      query: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        first: jest.fn().mockResolvedValue(options.tenant),
      })),
    };
    const userTenantModel = {
      query: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        first: jest.fn().mockResolvedValue(options.membership),
      })),
    };
    const systemUserModel = {
      query: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        patch,
      })),
    };

    const service = new SetDefaultWorkspaceService(
      userTenantModel as never,
      systemUserModel as never,
      tenantModel as never,
      { emitAsync } as never,
    );

    return { service, patch, emitAsync };
  };

  it('rejects setting an unready workspace as default', async () => {
    const { service, patch } = makeService({
      tenant: { id: 10, isActive: true, isReady: false },
      membership: { id: 1 },
    });

    await expect(service.setDefaultWorkspace(7, 'org-10')).rejects.toThrow(
      BadRequestException,
    );
    expect(patch).not.toHaveBeenCalled();
  });

  it('rejects setting an inactive or deleting workspace as default', async () => {
    const { service, patch } = makeService({
      tenant: { id: 10, isActive: false, isReady: true },
      membership: { id: 1 },
    });

    await expect(service.setDefaultWorkspace(7, 'org-10')).rejects.toThrow(
      BadRequestException,
    );
    expect(patch).not.toHaveBeenCalled();
  });

  it('rejects when user is not a member of the workspace', async () => {
    const { service, patch } = makeService({
      tenant: { id: 10, isActive: true, isReady: true },
      membership: null,
    });

    await expect(service.setDefaultWorkspace(7, 'org-10')).rejects.toThrow(
      NotFoundException,
    );
    expect(patch).not.toHaveBeenCalled();
  });

  it('sets defaultTenantId for a ready, active membership', async () => {
    const { service, patch, emitAsync } = makeService({
      tenant: { id: 10, isActive: true, isReady: true },
      membership: { id: 1 },
    });

    await service.setDefaultWorkspace(7, 'org-10');
    expect(patch).toHaveBeenCalledWith({ defaultTenantId: 10 });
    expect(emitAsync).toHaveBeenCalled();
  });
});
