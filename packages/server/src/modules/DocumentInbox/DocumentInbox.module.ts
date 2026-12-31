import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { AnalyticsCoreModule } from '@/modules/Analytics/AnalyticsCore.module';
import { AttachmentsModule } from '@/modules/Attachments/Attachment.module';
import { MailModule } from '@/modules/Mail/Mail.module';
import { S3Module } from '@/modules/S3/S3.module';
import { InjectSystemModel } from '@/modules/System/SystemModels/SystemModels.module';
import { RegisterTenancyModel } from '@/modules/Tenancy/TenancyModels/Tenancy.module';
import { inboxConfig, INBOX_QUEUE } from './DocumentInbox.config';
import { DocumentInboxController } from './DocumentInbox.controller';
import { InboxProcessor } from './Inbox.processor';
import { InboxAccess } from './InboxAccess.service';
import { InboxCleanup } from './InboxCleanup.service';
import { InboxDeliveryService } from './InboxDelivery.service';
import { InboxFiling } from './InboxFiling.service';
import { InboxJobs } from './InboxJobs.service';
import { InboxReview } from './InboxReview.service';
import { InboxScanner } from './InboxScanner.service';
import { InboxSettings } from './InboxSettings.service';
import { DocumentInbox } from './models/DocumentInbox';
import { InboxFile } from './models/InboxFile';
import { InboxMessage } from './models/InboxMessage';
import { ResendReceivingController } from './ResendReceiving.controller';
import { ResendReceiving } from './ResendReceiving.service';

@Module({
  imports: [
    ConfigModule.forFeature(inboxConfig),
    AnalyticsCoreModule,
    AttachmentsModule,
    MailModule,
    S3Module,
    RegisterTenancyModel(InboxMessage),
    RegisterTenancyModel(InboxFile),
    BullModule.registerQueue({
      name: INBOX_QUEUE,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    }),
  ],
  controllers: [DocumentInboxController, ResendReceivingController],
  providers: [
    InjectSystemModel(DocumentInbox),
    InboxAccess,
    InboxSettings,
    InboxReview,
    InboxFiling,
    InboxCleanup,
    InboxDeliveryService,
    InboxJobs,
    InboxProcessor,
    InboxScanner,
    ResendReceiving,
  ],
  exports: [InboxCleanup],
})
export class DocumentInboxModule {}
