import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import type { EnterpriseLicenseService } from './EnterpriseLicense.service';
import { EnterpriseLicenseRefreshService } from './EnterpriseLicenseRefresh.service';

/** Provides an installation-wide check without any tenant or request context. */
function refreshContext(isCloud = false) {
  const licenses = {
    isCloud,
    revalidate: jest.fn().mockResolvedValue(undefined),
  };
  const service = new EnterpriseLicenseRefreshService(
    licenses as unknown as EnterpriseLicenseService,
  );
  return { service, licenses };
}

/** Covers one installation-wide check on startup and every hour. */
describe('Enterprise license refresh', () => {
  /** Each server process checks its one credential regardless of the tenant count. */
  it('validates once at boot and schedules one hourly check', async () => {
    const { service, licenses } = refreshContext();
    const app = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [
        { provide: EnterpriseLicenseRefreshService, useValue: service },
      ],
    }).compile();
    try {
      await app.init();
      expect(licenses.revalidate).toHaveBeenCalledTimes(1);
      expect(licenses.revalidate).toHaveBeenCalledWith();
      const jobs = [...app.get(SchedulerRegistry).getCronJobs().values()];
      expect(jobs).toHaveLength(1);
      const [next, following] = jobs[0].nextDates(2);
      expect(next.minute).toBe(0);
      expect(following.diff(next, 'hours').hours).toBe(1);
      await service.refresh();
      expect(licenses.revalidate).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  /** Cloud deployments do not read or verify self-hosted credentials. */
  it('skips both startup and hourly work on Cloud', async () => {
    const { service, licenses } = refreshContext(true);
    await service.onApplicationBootstrap();
    await service.refresh();
    expect(licenses.revalidate).not.toHaveBeenCalled();
  });

  /** An outage must not break startup, cause overlapping requests or prevent a retry. */
  it('skips overlapping checks and retries after an outage', async () => {
    const { service, licenses } = refreshContext();
    licenses.revalidate.mockRejectedValueOnce(new Error('unavailable'));
    await Promise.all([service.onApplicationBootstrap(), service.refresh()]);
    expect(licenses.revalidate).toHaveBeenCalledTimes(1);
    await service.refresh();
    expect(licenses.revalidate).toHaveBeenCalledTimes(2);
  });
});
