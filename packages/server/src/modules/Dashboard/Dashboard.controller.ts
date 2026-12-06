import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiResponse,
  getSchemaPath,
  ApiExtraModels,
} from '@nestjs/swagger';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { ReportsAction } from '../FinancialStatements/types/Report.types';
import { AuthorizationGuard } from '../Roles/Authorization.guard';
import { PermissionGuard } from '../Roles/Permission.guard';
import { RequirePermission } from '../Roles/RequirePermission.decorator';
import { AbilitySubject } from '../Roles/Roles.types';
import { DashboardBalanceSummaryService } from './DashboardBalanceSummary.service';
import { DashboardCashFlowService } from './DashboardCashFlow.service';
import { DashboardIncomeAndExpensesService } from './DashboardIncomeAndExpenses.service';
import { DashboardNetProfitService } from './DashboardNetProfit.service';
import { DashboardService } from './Dashboard.service';
import { DashboardBalanceSummaryResponseDto } from './dtos/DashboardBalanceSummaryResponse.dto';
import { DashboardCashFlowResponseDto } from './dtos/DashboardCashFlowResponse.dto';
import { DashboardDateRangeQueryDto } from './dtos/DashboardDateRangeQuery.dto';
import { DashboardIncomeAndExpensesResponseDto } from './dtos/DashboardIncomeAndExpensesResponse.dto';
import { DashboardNetProfitQueryDto } from './dtos/DashboardNetProfitQuery.dto';
import { DashboardNetProfitResponseDto } from './dtos/DashboardNetProfitResponse.dto';
import { GetDashboardBootMetaResponseDto } from './dtos/GetDashboardBootMetaResponse.dto';

@ApiTags('Dashboard')
@Controller('dashboard')
@ApiExtraModels(GetDashboardBootMetaResponseDto)
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly balanceSummaryService: DashboardBalanceSummaryService,
    private readonly cashFlowService: DashboardCashFlowService,
    private readonly incomeAndExpensesService: DashboardIncomeAndExpensesService,
    private readonly netProfitService: DashboardNetProfitService,
  ) {}

  @ApiOperation({ summary: 'Get dashboard boot metadata' })
  @ApiResponse({
    status: 200,
    description: 'The dashboard details have been successfully retrieved.',
    schema: { $ref: getSchemaPath(GetDashboardBootMetaResponseDto) },
  })
  @Get('boot')
  getBootMeta() {
    return this.dashboardService.getBootMeta();
  }

  @Get('receivables')
  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission(ReportsAction.READ_AR_AGING_SUMMARY, AbilitySubject.Report)
  @ApiCommonHeaders()
  @ApiOperation({ summary: 'Get outstanding receivables for the dashboard' })
  @ApiOkResponse({ type: DashboardBalanceSummaryResponseDto })
  getReceivables() {
    return this.balanceSummaryService.getReceivables();
  }

  @Get('payables')
  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission(ReportsAction.READ_AP_AGING_SUMMARY, AbilitySubject.Report)
  @ApiCommonHeaders()
  @ApiOperation({ summary: 'Get outstanding payables for the dashboard' })
  @ApiOkResponse({ type: DashboardBalanceSummaryResponseDto })
  getPayables() {
    return this.balanceSummaryService.getPayables();
  }

  @Get('cash-flow')
  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission(ReportsAction.READ_CASHFLOW, AbilitySubject.Report)
  @ApiCommonHeaders()
  @ApiOperation({
    summary: 'Get cash balances and movements for the dashboard',
  })
  @ApiOkResponse({ type: DashboardCashFlowResponseDto })
  getCashFlow(@Query() query: DashboardDateRangeQueryDto) {
    return this.cashFlowService.getCashFlow(query);
  }

  @Get('net-profit')
  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission(ReportsAction.READ_PROFIT_LOSS, AbilitySubject.Report)
  @ApiCommonHeaders()
  @ApiOperation({
    summary: 'Get net profit and monthly totals for the dashboard',
  })
  @ApiOkResponse({ type: DashboardNetProfitResponseDto })
  getNetProfit(@Query() query: DashboardNetProfitQueryDto) {
    return this.netProfitService.getNetProfit(query);
  }

  @Get('income-and-expenses')
  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission(ReportsAction.READ_PROFIT_LOSS, AbilitySubject.Report)
  @ApiCommonHeaders()
  @ApiOperation({ summary: 'Get income and expenses for the dashboard' })
  @ApiOkResponse({ type: DashboardIncomeAndExpensesResponseDto })
  getIncomeAndExpenses(@Query() query: DashboardDateRangeQueryDto) {
    return this.incomeAndExpensesService.getIncomeAndExpenses(query);
  }
}
