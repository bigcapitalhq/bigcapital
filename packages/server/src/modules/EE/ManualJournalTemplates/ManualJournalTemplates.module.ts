import { Module } from '@nestjs/common';
import { ManualJournalsModule } from '@/modules/ManualJournals/ManualJournals.module';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { RegisterTenancyModel } from '@/modules/Tenancy/TenancyModels/Tenancy.module';
import { ManualJournalTemplatesController } from './ManualJournalTemplates.controller';
import { ManualJournalTemplatesService } from './ManualJournalTemplates.service';
import { ManualJournalTemplate } from './models/ManualJournalTemplate';

@Module({
  imports: [
    TenancyModule,
    ManualJournalsModule,
    RegisterTenancyModel(ManualJournalTemplate),
  ],
  controllers: [ManualJournalTemplatesController],
  providers: [ManualJournalTemplatesService],
})
export class ManualJournalTemplatesModule {}
