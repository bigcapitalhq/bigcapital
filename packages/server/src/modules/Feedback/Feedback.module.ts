import { Module } from '@nestjs/common';
import { PostHogModule } from '../EventsTracker/postHog.module';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { FeedbackController } from './Feedback.controller';
import { FeedbackService } from './Feedback.service';

@Module({
  imports: [TenancyModule, PostHogModule],
  controllers: [FeedbackController],
  providers: [FeedbackService],
  exports: [FeedbackService],
})
export class FeedbackModule {}
