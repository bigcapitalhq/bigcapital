import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ClsModule, ClsService } from 'nestjs-cls';
import { PostHog } from 'posthog-node';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { EventTrackerService } from './EventTracker.service';
import { POSTHOG_PROVIDER } from './PostHog.constants';
import { PostHogModule } from './postHog.module';

@Module({
  providers: [
    {
      provide: TenancyContext,
      useFactory: () => ({
        getTenant: jest.fn().mockResolvedValue({ id: 22 }),
        getSystemUser: jest.fn().mockResolvedValue({ id: 11 }),
      }),
    },
  ],
  exports: [TenancyContext],
})
class TestTenancyModule {}

describe('PostHogModule', () => {
  const host = 'https://posthog.example.com';

  /**
   * Builds the tracking module with a real CLS context and stubbed tenant
   * lookups. Omit the API key to test disabled tracking.
   */
  const createModule = (apiKey?: string) =>
    Test.createTestingModule({
      imports: [
        ClsModule.forRoot({ global: true }),
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ posthog: { apiKey, host } })],
        }),
        PostHogModule,
      ],
    })
      .overrideModule(TenancyModule)
      .useModule(TestTenancyModule)
      .compile();

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('reports why tracking is disabled when no project key is configured', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const module = await createModule();

    expect(module.get(POSTHOG_PROVIDER)).toBeNull();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('POSTHOG_API_KEY'),
    );
    await module.close();
  });

  it('skips user tracking for automated jobs without looking up a user', async () => {
    const capture = jest
      .spyOn(PostHog.prototype, 'capture')
      .mockImplementation();
    const module = await createModule('phc_test');
    const cls = module.get(ClsService);
    const context = module.get(TenancyContext);

    await cls.run(async () => {
      cls.set('organizationId', 'secondary');
      await module
        .get(EventTrackerService)
        .trackEvent({ event: 'Account created' });
    });

    expect(context.getTenant).not.toHaveBeenCalled();
    expect(context.getSystemUser).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    await module.close();
  });

  it('attributes authenticated events to the current tenant and user', async () => {
    const capture = jest
      .spyOn(PostHog.prototype, 'capture')
      .mockImplementation();
    const module = await createModule('phc_test');
    const cls = module.get(ClsService);

    await cls.run(async () => {
      cls.set('organizationId', 'secondary');
      cls.set('userId', 11);
      await module
        .get(EventTrackerService)
        .trackEvent({ event: 'Account created' });
    });

    expect(capture).toHaveBeenCalledWith({
      distinctId: 'tenant-22-user-11',
      groups: { organization: '22' },
      event: 'Account created',
      properties: { tenantId: 22, userId: 11 },
    });
    await module.close();
  });

  it.each([200, 401])(
    'queues a capture and handles an HTTP %i response',
    async (status) => {
      jest.useFakeTimers();
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const fetch = jest.spyOn(PostHog.prototype, 'fetch').mockResolvedValue({
        status,
        text: async () => '',
        json: async () => ({}),
      });
      const module = await createModule('phc_test');

      module.get(EventTrackerService).trackEventForIdentity({
        distinctId: 'tenant-1-user-2',
        event: 'Auth Signed-in',
      });
      await jest.advanceTimersByTimeAsync(20_000);

      expect(fetch).toHaveBeenCalledWith(
        `${host}/batch/`,
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('Auth Signed-in'),
        }),
      );
      if (status === 401) {
        expect(warn).toHaveBeenCalledWith('PostHog request failed (HTTP 401).');
      } else {
        expect(warn).not.toHaveBeenCalled();
      }
      await module.close();
    },
  );
});
