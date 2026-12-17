import { AuthSigninService } from './AuthSignin.service';

describe('AuthSigninService.resolveSigninTenant', () => {
  /** Creates a minimal tenant fixture with configurable active and ready flags. */
  const makeTenant = (
    id: number,
    opts: { isActive?: boolean; isReady?: boolean } = {},
  ) => ({
    id,
    organizationId: `org-${id}`,
    isActive: opts.isActive ?? true,
    isReady: opts.isReady ?? true,
  });

  /** Builds an `AuthSigninService` instance backed by the provided memberships. */
  const makeService = (
    memberships: Array<{
      tenantId: number;
      tenant: ReturnType<typeof makeTenant> | null;
    }>,
  ) => {
    const userTenantModel = {
      query: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        withGraphFetched: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockResolvedValue(memberships),
      })),
    };

    return new AuthSigninService(
      {} as never,
      {} as never,
      userTenantModel as never,
      {} as never,
      {} as never,
      {} as never,
    );
  };

  it('prefers a ready, active organization over an unready defaultTenantId', async () => {
    const unreadyDefault = makeTenant(1, { isActive: true, isReady: false });
    const readyOrg = makeTenant(2, { isActive: true, isReady: true });
    const service = makeService([
      { tenantId: 1, tenant: unreadyDefault },
      { tenantId: 2, tenant: readyOrg },
    ]);

    const selected = await service.resolveSigninTenant({
      id: 42,
      defaultTenantId: 1,
      tenantId: 1,
    } as never);

    expect(selected?.id).toBe(2);
  });

  it('keeps a ready, active defaultTenantId ahead of other ready organizations', async () => {
    const firstReady = makeTenant(1, { isActive: true, isReady: true });
    const readyDefault = makeTenant(2, { isActive: true, isReady: true });
    const service = makeService([
      { tenantId: 1, tenant: firstReady },
      { tenantId: 2, tenant: readyDefault },
    ]);

    const selected = await service.resolveSigninTenant({
      id: 42,
      defaultTenantId: 2,
      tenantId: 1,
    } as never);

    expect(selected?.id).toBe(2);
  });

  it('skips inactive or removed defaultTenantId and selects a ready, active membership', async () => {
    const inactiveDefault = makeTenant(1, { isActive: false, isReady: true });
    const readyOrg = makeTenant(3, { isActive: true, isReady: true });
    const service = makeService([
      { tenantId: 1, tenant: inactiveDefault },
      { tenantId: 3, tenant: readyOrg },
    ]);

    const selected = await service.resolveSigninTenant({
      id: 42,
      defaultTenantId: 99,
      tenantId: 1,
    } as never);

    expect(selected?.id).toBe(3);
  });

  it('preserves onboarding when a new account only has an unready active organization', async () => {
    const onboardingOrg = makeTenant(1, { isActive: true, isReady: false });
    const service = makeService([{ tenantId: 1, tenant: onboardingOrg }]);

    const selected = await service.resolveSigninTenant({
      id: 42,
      defaultTenantId: null,
      tenantId: 1,
    } as never);

    expect(selected?.id).toBe(1);
  });

  it('returns null when no active membership exists', async () => {
    const inactiveOrg = makeTenant(1, { isActive: false, isReady: true });
    const service = makeService([{ tenantId: 1, tenant: inactiveOrg }]);

    const selected = await service.resolveSigninTenant({
      id: 42,
      defaultTenantId: 1,
      tenantId: 1,
    } as never);

    expect(selected).toBeNull();
  });
});
