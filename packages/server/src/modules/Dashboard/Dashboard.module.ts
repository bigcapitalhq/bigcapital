import { Module } from '@nestjs/common';
import { DashboardService } from './Dashboard.service';
import { FeaturesModule } from '../Features/Features.module';
import { RolesModule } from '../Roles/Roles.module';
import { DashboardController } from './Dashboard.controller';
import { DashboardBalanceSummaryService } from './DashboardBalanceSummary.service';
import { DashboardCashFlowService } from './DashboardCashFlow.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';

@Module({
  imports: [TenancyModule, FeaturesModule, RolesModule],
  providers: [
    DashboardService,
    DashboardBalanceSummaryService,
    DashboardCashFlowService,
  ],
  controllers: [DashboardController],
})
export class DashboardModule {}
