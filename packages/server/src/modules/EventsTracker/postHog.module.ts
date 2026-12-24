import { Logger, Module } from '@nestjs/common';
import { PostHog } from 'posthog-node';
import { EventTrackerService } from './EventTracker.service';
import { ConfigService } from '@nestjs/config';
import { POSTHOG_PROVIDER } from './PostHog.constants';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { ImportContextModule } from '../Import/ImportContext.module';

@Module({
  imports: [TenancyModule, ImportContextModule],
  providers: [
    EventTrackerService,
    {
      provide: POSTHOG_PROVIDER,
      useFactory: (configService: ConfigService) => {
        const logger = new Logger(PostHogModule.name);
        const apiKey = configService.get<string>('posthog.apiKey')?.trim();
        if (!apiKey) {
          logger.log(
            'PostHog tracking is disabled because POSTHOG_API_KEY is missing or empty.',
          );
          return null;
        }

        const posthog = new PostHog(apiKey, {
          host: configService.get<string>('posthog.host'),
        });
        posthog.on('error', (error?: { response?: { status?: number } }) => {
          const status = error?.response?.status;
          logger.warn(
            typeof status === 'number'
              ? `PostHog request failed (HTTP ${status}).`
              : 'PostHog request failed before receiving an HTTP response.',
          );
        });
        return posthog;
      },
      inject: [ConfigService],
    },
  ],
  exports: [EventTrackerService, POSTHOG_PROVIDER],
})
export class PostHogModule {}
