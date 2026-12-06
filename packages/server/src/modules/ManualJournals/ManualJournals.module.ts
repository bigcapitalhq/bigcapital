import { Module } from '@nestjs/common';
import { CreateManualJournalService } from './commands/CreateManualJournal.service';
import { EditManualJournal } from './commands/EditManualJournal.service';
import { DeleteManualJournalService } from './commands/DeleteManualJournal.service';
import { PublishManualJournal } from './commands/PublishManualJournal.service';
import { CommandManualJournalValidators } from './commands/CommandManualJournalValidators.service';
import { AutoIncrementManualJournal } from './commands/AutoIncrementManualJournal.service';
import { ManualJournalBranchesDTOTransformer } from '../Branches/integrations/ManualJournals/ManualJournalDTOTransformer.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { AutoIncrementOrdersService } from '../AutoIncrementOrders/AutoIncrementOrders.service';
import { BranchesModule } from '../Branches/Branches.module';
import { TrackingCategoriesModule } from '../TrackingCategories/TrackingCategories.module';
import { ManualJournalsController } from './ManualJournals.controller';
import { ManualJournalsApplication } from './ManualJournalsApplication.service';
import { GetManualJournal } from './queries/GetManualJournal.service';
import { GetManualJournalProjects } from './queries/GetManualJournalProjects.service';
import { ManualJournalWriteGLSubscriber } from './commands/ManualJournalGLEntriesSubscriber';
import { ManualJournalGLEntries } from './commands/ManualJournalGLEntries';
import { LedgerModule } from '../Ledger/Ledger.module';
import { ManualJournalsExportable } from './commands/ManualJournalExportable';
import { ManualJournalImportable } from './commands/ManualJournalsImport';
import { GetManualJournals } from './queries/GetManualJournals.service';
import { DynamicListModule } from '../DynamicListing/DynamicList.module';
import { BulkDeleteManualJournalsService } from './BulkDeleteManualJournals.service';
import { ValidateBulkDeleteManualJournalsService } from './ValidateBulkDeleteManualJournals.service';
import { RegisterTenancyModel } from '../Tenancy/TenancyModels/Tenancy.module';
import { ManualJournalTemplatesController } from './ManualJournalTemplates.controller';
import { ManualJournalTemplatesService } from './ManualJournalTemplates.service';
import { ManualJournalProject } from './models/ManualJournalProject';
import { ManualJournalTemplate } from './models/ManualJournalTemplate';

@Module({
  imports: [
    TenancyModule,
    BranchesModule,
    TrackingCategoriesModule,
    LedgerModule,
    DynamicListModule,
    RegisterTenancyModel(ManualJournalTemplate),
    RegisterTenancyModel(ManualJournalProject),
  ],
  controllers: [ManualJournalsController, ManualJournalTemplatesController],
  providers: [
    ManualJournalTemplatesService,
    CreateManualJournalService,
    EditManualJournal,
    DeleteManualJournalService,
    PublishManualJournal,
    CommandManualJournalValidators,
    AutoIncrementManualJournal,
    CommandManualJournalValidators,
    ManualJournalBranchesDTOTransformer,
    AutoIncrementOrdersService,
    ManualJournalsApplication,
    GetManualJournal,
    GetManualJournalProjects,
    GetManualJournals,
    ManualJournalGLEntries,
    ManualJournalWriteGLSubscriber,
    ManualJournalsExportable,
    ManualJournalImportable,
    BulkDeleteManualJournalsService,
    ValidateBulkDeleteManualJournalsService,
  ],
  exports: [
    ManualJournalsExportable,
    ManualJournalImportable,
    CreateManualJournalService,
    CommandManualJournalValidators,
  ],
})
export class ManualJournalsModule {}
