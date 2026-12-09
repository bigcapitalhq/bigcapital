import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PostHog } from 'posthog-node';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { EventTrackerService } from './EventTracker.service';
import { POSTHOG_PROVIDER } from './PostHog.constants';
import { PostHogModule } from './postHog.module';

@Module({
  providers: [{ provide: TenancyContext, useValue: {} }],
  exports: [TenancyContext],
})
class TestTenancyModule {}

describe('PostHogModule', () => {
  const host = 'https://posthog.example.com';

  const createModule = (apiKey?: string) =>
    Test.createTestingModule({
      imports: [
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
