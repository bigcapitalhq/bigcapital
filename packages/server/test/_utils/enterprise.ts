import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { app } from '../init-app-test';

/**
 * Provides a license only within the current suite without changing the shared test server.
 */
export function useEnterpriseLicense() {
  let license: jest.SpyInstance;

  /** Keeps the actual feature switches and guards in use for Enterprise tests. */
  beforeAll(() => {
    license = jest
      .spyOn(app.get(EnterpriseLicenseService), 'isActive')
      .mockReturnValue(true);
  });

  /** Restores the server's actual license status. */
  afterAll(() => license.mockRestore());
}
