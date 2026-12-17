import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { GetAuthenticatedAccount } from './GetAuthedAccount.service';

/** Checks that pending users can retrieve only their account details before workspace setup. */
it('returns account status without loading organization data', async () => {
  const account = {
    id: 1,
    firstName: 'Test',
    lastName: 'User',
    email: 'pending@example.org',
    active: true,
    verified: false,
    tenantId: 2,
    language: 'en',
  };
  const context = {
    getSystemUser: jest.fn().mockResolvedValue({
      ...account,
      password: 'hash',
      verifyToken: 'pending-token',
      googleId: null,
      defaultTenantId: 3,
    }),
  } as unknown as TenancyContext;
  const service = new GetAuthenticatedAccount(context);

  await expect(service.getAccount()).resolves.toEqual(account);
});
