import { SalesChannelConnectorsModule } from './SalesChannels/SalesChannelConnectors.module';
import { Module } from '@nestjs/common';
import { AuditLogsModule } from './AuditLogs/AuditLogs.module';
import { BatchesModule } from './Batches/Batches.module';
import { BillLandedCostsModule } from './BillLandedCosts/BillLandedCosts.module';
import { BudgetsModule } from './Budgets/Budgets.module';
import { BudgetVsActualModule } from './BudgetVsActual/BudgetVsActual.module';
import { ManualJournalTemplatesModule } from './ManualJournalTemplates/ManualJournalTemplates.module';
import { RecurringJournalsModule } from './RecurringJournals/RecurringJournals.module';

@Module({
  imports: [
    SalesChannelConnectorsModule,
    AuditLogsModule,
    BatchesModule,
    BillLandedCostsModule,
    BudgetsModule,
    BudgetVsActualModule,
    ManualJournalTemplatesModule,
    RecurringJournalsModule,
  ],
  exports: [
    AuditLogsModule,
    BatchesModule,
    BillLandedCostsModule,
    BudgetsModule,
    RecurringJournalsModule,
  ],
})
export class EEModule {}
