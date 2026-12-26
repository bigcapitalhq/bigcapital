import { Module } from '@nestjs/common';
import { DashboardService } from './Dashboard.service';
import { FeaturesModule } from '../Features/Features.module';
import { FeedbackModule } from '../Feedback/Feedback.module';
import { FinancialSheetCommonModule } from '../FinancialStatements/common/FinancialSheetCommon.module';
import { RolesModule } from '../Roles/Roles.module';
import { DashboardController } from './Dashboard.controller';
import { DashboardBalanceSummaryService } from './DashboardBalanceSummary.service';
import { DashboardCacheService } from './DashboardCache.service';
import { DashboardCashFlowService } from './DashboardCashFlow.service';
import { DashboardIncomeAndExpensesService } from './DashboardIncomeAndExpenses.service';
import { DashboardNetProfitService } from './DashboardNetProfit.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';

@Module({
  imports: [
    TenancyModule,
    FeaturesModule,
    FeedbackModule,
    FinancialSheetCommonModule,
    RolesModule,
  ],
  providers: [
    DashboardService,
    DashboardBalanceSummaryService,
    DashboardCacheService,
    DashboardCashFlowService,
    DashboardIncomeAndExpensesService,
    DashboardNetProfitService,
  ],
  controllers: [DashboardController],
})
export class DashboardModule {}
