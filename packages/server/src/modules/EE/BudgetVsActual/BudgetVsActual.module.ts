import { Module } from '@nestjs/common';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { BudgetsFeatureGuard } from '@/modules/EE/Budgets/BudgetsFeatureGuard';
import { FeaturesModule } from '@/modules/Features/Features.module';
import { FinancialSheetCommonModule } from '@/modules/FinancialStatements/common/FinancialSheetCommon.module';
import { BalanceSheetModule } from '@/modules/FinancialStatements/modules/BalanceSheet/BalanceSheet.module';
import { ProfitLossSheetModule } from '@/modules/FinancialStatements/modules/ProfitLossSheet/ProfitLossSheet.module';
import { BudgetVsActualActualStatement } from './BudgetVsActualActualStatement';
import { BudgetVsActualController } from './BudgetVsActual.controller';
import { BudgetVsActualApplication } from './BudgetVsActualApplication';
import { BudgetVsActualService } from './BudgetVsActualService';
import { BudgetVsActualRepository } from './BudgetVsActualRepository';
import { BudgetVsActualMeta } from './BudgetVsActualMeta';
import { BudgetVsActualTableInjectable } from './BudgetVsActualTableInjectable';
import { BudgetVsActualExportInjectable } from './BudgetVsActualExportInjectable';
import { BudgetVsActualPdfInjectable } from './BudgetVsActualPdfInjectable';

@Module({
  imports: [
    TenancyModule,
    FinancialSheetCommonModule,
    FeaturesModule,
    BalanceSheetModule,
    ProfitLossSheetModule,
  ],
  controllers: [BudgetVsActualController],
  providers: [
    BudgetVsActualApplication,
    BudgetVsActualService,
    BudgetVsActualActualStatement,
    BudgetVsActualRepository,
    BudgetVsActualMeta,
    BudgetVsActualTableInjectable,
    BudgetVsActualExportInjectable,
    BudgetVsActualPdfInjectable,
    BudgetsFeatureGuard,
  ],
})
export class BudgetVsActualModule {}
