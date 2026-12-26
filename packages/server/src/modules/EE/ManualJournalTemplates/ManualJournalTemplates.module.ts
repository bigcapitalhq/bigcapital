import { Module } from '@nestjs/common';
import { FeaturesModule } from '@/modules/Features/Features.module';
import { ManualJournalsModule } from '@/modules/ManualJournals/ManualJournals.module';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { RegisterTenancyModel } from '@/modules/Tenancy/TenancyModels/Tenancy.module';
import { BulkDeleteManualJournalTemplates } from './commands/BulkDeleteManualJournalTemplates.service';
import { CreateManualJournalTemplate } from './commands/CreateManualJournalTemplate.service';
import { DeleteManualJournalTemplate } from './commands/DeleteManualJournalTemplate.service';
import { EditManualJournalTemplate } from './commands/EditManualJournalTemplate.service';
import { PrepareManualJournalTemplate } from './commands/PrepareManualJournalTemplate.service';
import { ManualJournalTemplatesController } from './ManualJournalTemplates.controller';
import { ManualJournalTemplate } from './models/ManualJournalTemplate';
import { ManualJournalTemplateEntry } from './models/ManualJournalTemplateEntry';
import { GetManualJournalTemplate } from './queries/GetManualJournalTemplate.service';
import { GetManualJournalTemplates } from './queries/GetManualJournalTemplates.service';

const models = [
  RegisterTenancyModel(ManualJournalTemplate),
  RegisterTenancyModel(ManualJournalTemplateEntry),
];

@Module({
  imports: [TenancyModule, ManualJournalsModule, FeaturesModule, ...models],
  controllers: [ManualJournalTemplatesController],
  providers: [
    GetManualJournalTemplates,
    GetManualJournalTemplate,
    PrepareManualJournalTemplate,
    CreateManualJournalTemplate,
    EditManualJournalTemplate,
    DeleteManualJournalTemplate,
    BulkDeleteManualJournalTemplates,
  ],
})
export class ManualJournalTemplatesModule {}
