import { IS_PUBLIC_ROUTE } from '../Auth/Auth.constants';
import { IS_TENANT_AGNOSTIC } from './TenancyGlobal.guard';
import {
  IGNORE_TENANT_MODELS_INITIALIZE,
  TenancyInitializeModelsGuard,
} from './TenancyInitializeModels.guard';

const buildContext = () =>
  ({
    getHandler: () => undefined,
    getClass: () => undefined,
  }) as never;

const buildGuard = ({
  publicRoute = false,
  tenantAgnostic = false,
  ignored = false,
  tenantModelsInit = jest.fn().mockResolvedValue(true),
}: {
  publicRoute?: boolean;
  tenantAgnostic?: boolean;
  ignored?: boolean;
  tenantModelsInit?: jest.Mock;
} = {}) => {
  const reflector = {
    getAllAndOverride: jest.fn().mockImplementation((key: string) => {
      if (key === IS_PUBLIC_ROUTE) return publicRoute;
      if (key === IS_TENANT_AGNOSTIC) return tenantAgnostic;
      if (key === IGNORE_TENANT_MODELS_INITIALIZE) return ignored;
      return undefined;
    }),
  };
  const guard = new TenancyInitializeModelsGuard(
    tenantModelsInit as never,
    reflector as never,
  );
  return { guard, tenantModelsInit };
};

describe('TenancyInitializeModelsGuard', () => {
  it('allows public routes without initializing the tenant models', async () => {
    const { guard, tenantModelsInit } = buildGuard({ publicRoute: true });

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(tenantModelsInit).not.toHaveBeenCalled();
  });

  it('allows tenant-agnostic routes without initializing the tenant models', async () => {
    const { guard, tenantModelsInit } = buildGuard({ tenantAgnostic: true });

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(tenantModelsInit).not.toHaveBeenCalled();
  });

  it('allows ignored routes without initializing the tenant models', async () => {
    const { guard, tenantModelsInit } = buildGuard({ ignored: true });

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(tenantModelsInit).not.toHaveBeenCalled();
  });

  it('initializes the tenant models for regular routes', async () => {
    const { guard, tenantModelsInit } = buildGuard();

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(tenantModelsInit).toHaveBeenCalledTimes(1);
  });

  it('allows the request when the initialization fails', async () => {
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const { guard, tenantModelsInit } = buildGuard({
      tenantModelsInit: jest.fn().mockRejectedValue(new Error('db is down')),
    });

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(tenantModelsInit).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });
});
