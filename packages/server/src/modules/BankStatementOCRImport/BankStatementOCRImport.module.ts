import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { BankingCategorizeModule } from '@/modules/BankingCategorize/BankingCategorize.module';
import { S3Module } from '@/modules/S3/S3.module';
import { RegisterTenancyModel } from '@/modules/Tenancy/TenancyModels/Tenancy.module';
import { BankStatementOCRPreviewModule } from './BankStatementOCRPreview.module';
import { BankStatementDraftController } from './BankStatementDraft.controller';
import { BankStatementCleanupService } from './BankStatementCleanup.service';
import { BankStatementDraftService } from './BankStatementDraft.service';
import { BankStatementRowsService } from './BankStatementRows.service';
import { BankStatementReviewService } from './BankStatementReview.service';
import { PostBankStatementService } from './PostBankStatement.service';
import { BankStatementStorageService } from './BankStatementStorage.service';
import { BankStatementProcessor } from './jobs/BankStatement.processor';
import { statementQueue } from './jobs/BankStatementJobs';
import { BankStatementImport } from './models/BankStatementImport';
import { BankStatementImportRow } from './models/BankStatementImportRow';

@Module({
  imports: [
    BankStatementOCRPreviewModule,
    BankingCategorizeModule,
    S3Module,
    RegisterTenancyModel(BankStatementImport),
    RegisterTenancyModel(BankStatementImportRow),
    BullModule.registerQueue({
      name: statementQueue,
      defaultJobOptions: {
        attempts: 8,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    }),
  ],
  controllers: [BankStatementDraftController],
  providers: [
    BankStatementStorageService,
    BankStatementCleanupService,
    BankStatementDraftService,
    BankStatementRowsService,
    BankStatementReviewService,
    PostBankStatementService,
    BankStatementProcessor,
  ],
})
export class BankStatementOCRImportModule {}
