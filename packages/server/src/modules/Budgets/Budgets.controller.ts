import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Ability } from '@casl/ability';
import {
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { PaginatedResponseDto } from '@/common/dtos/PaginatedResults.dto';
import { AccountAction } from '@/modules/Accounts/Accounts.types';
import {
  RequirePermission,
  RequirePermissions,
} from '@/modules/Roles/RequirePermission.decorator';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { ReportsAction } from '@/modules/FinancialStatements/types/Report.types';
import { BudgetsApplication } from './BudgetsApplication.service';
import { BulkDeleteBudgetsDto } from './dtos/BulkDeleteBudgets.dto';
import { CreateBudgetDto, EditBudgetDto } from './dtos/Budget.dto';
import { BudgetAccountsResponseDto } from './dtos/BudgetAccountsResponse.dto';
import { GetBudgetAccountsQueryDto } from './dtos/GetBudgetAccountsQuery.dto';
import { GetBudgetPrefillQueryDto } from './dtos/GetBudgetPrefillQuery.dto';
import { GetBudgetsQueryDto } from './dtos/GetBudgetsQuery.dto';
import {
  BudgetPrefillResponseDto,
  BudgetResponseDto,
} from './dtos/BudgetResponse.dto';
import { BudgetAction } from './types/Budgets.types';
import { BudgetsFeatureGuard } from './BudgetsFeatureGuard';

@Controller('budgets')
@ApiTags('Budgets')
@ApiExtraModels(
  BudgetResponseDto,
  BudgetPrefillResponseDto,
  PaginatedResponseDto,
)
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard, BudgetsFeatureGuard)
export class BudgetsController {
  constructor(private readonly budgetsApplication: BudgetsApplication) {}

  @Post()
  @RequirePermission(BudgetAction.Create, AbilitySubject.Budget)
  @ApiOperation({ summary: 'Create a new budget.' })
  @ApiResponse({
    status: 201,
    description: 'The budget has been successfully created.',
    schema: { $ref: getSchemaPath(BudgetResponseDto) },
  })
  public createBudget(@Body() budgetDTO: CreateBudgetDto) {
    return this.budgetsApplication.createBudget(budgetDTO);
  }

  @Put(':id')
  @RequirePermission(BudgetAction.Edit, AbilitySubject.Budget)
  @ApiOperation({ summary: 'Edit the given budget.' })
  @ApiResponse({
    status: 200,
    description: 'The budget has been successfully edited.',
    schema: { $ref: getSchemaPath(BudgetResponseDto) },
  })
  @ApiResponse({ status: 404, description: 'The budget not found.' })
  @ApiParam({
    name: 'id',
    required: true,
    type: Number,
    description: 'The budget id',
  })
  public editBudget(
    @Param('id') budgetId: number,
    @Body() budgetDTO: EditBudgetDto,
  ) {
    return this.budgetsApplication.editBudget(budgetId, budgetDTO);
  }

  @Delete(':id')
  @RequirePermission(BudgetAction.Delete, AbilitySubject.Budget)
  @ApiOperation({ summary: 'Delete the given budget.' })
  @ApiResponse({
    status: 200,
    description: 'The budget has been successfully deleted.',
  })
  @ApiResponse({ status: 404, description: 'The budget not found.' })
  @ApiParam({
    name: 'id',
    required: true,
    type: Number,
    description: 'The budget id',
  })
  public deleteBudget(@Param('id') budgetId: number) {
    return this.budgetsApplication.deleteBudget(budgetId);
  }

  @Post('bulk-delete')
  @HttpCode(200)
  @RequirePermission(BudgetAction.Delete, AbilitySubject.Budget)
  @ApiOperation({
    summary: 'Deletes multiple budgets in bulk.',
    description:
      'Deletes matching budgets in the current organization in one transaction.',
  })
  @ApiResponse({
    status: 200,
    description: 'The matching budgets have been successfully deleted.',
  })
  @ApiResponse({ status: 400, description: 'The budget IDs are invalid.' })
  public bulkDeleteBudgets(@Body() { ids }: BulkDeleteBudgetsDto) {
    return this.budgetsApplication.bulkDeleteBudgets(ids);
  }

  @Get('prefill')
  @RequirePermissions(
    { ability: BudgetAction.View, subject: AbilitySubject.Budget },
    {
      ability: ReportsAction.READ_BUDGET_VS_ACTUAL,
      subject: AbilitySubject.Report,
    },
  )
  @ApiOperation({
    summary: 'Retrieves the budget entries prefilled from previous actuals.',
  })
  @ApiResponse({
    status: 200,
    description:
      'The prefilled budget entries have been successfully retrieved.',
    schema: { $ref: getSchemaPath(BudgetPrefillResponseDto) },
  })
  public getBudgetPrefill(@Query() filterDTO: GetBudgetPrefillQueryDto) {
    return this.budgetsApplication.getBudgetPrefill(filterDTO);
  }

  @Get('accounts')
  @ApiOperation({ summary: 'Retrieves accounts grouped for the budget form.' })
  @ApiResponse({ status: 200, type: BudgetAccountsResponseDto })
  @ApiResponse({ status: 404, description: 'The budget was not found.' })
  public getBudgetAccounts(
    @Query() { budgetId }: GetBudgetAccountsQueryDto,
    @Req() { ability }: { ability: Ability },
  ) {
    const action = budgetId == null ? BudgetAction.Create : BudgetAction.View;
    if (!ability.can(action, AbilitySubject.Budget)) {
      throw new ForbiddenException(
        `You do not have permission to ${action} Budget`,
      );
    }
    const includeActiveAccounts =
      budgetId == null ||
      ability.can(BudgetAction.Edit, AbilitySubject.Budget) ||
      ability.can(AccountAction.VIEW, AbilitySubject.Account);

    return this.budgetsApplication.getBudgetAccounts(budgetId ?? undefined, {
      includeActiveAccounts,
    });
  }

  @Get(':id')
  @RequirePermission(BudgetAction.View, AbilitySubject.Budget)
  @ApiOperation({ summary: 'Retrieves the given budget details.' })
  @ApiResponse({
    status: 200,
    description: 'The budget details have been successfully retrieved.',
    schema: { $ref: getSchemaPath(BudgetResponseDto) },
  })
  @ApiResponse({ status: 404, description: 'The budget not found.' })
  @ApiParam({
    name: 'id',
    required: true,
    type: Number,
    description: 'The budget id',
  })
  public getBudget(@Param('id') budgetId: number) {
    return this.budgetsApplication.getBudget(budgetId);
  }

  @Get()
  @RequirePermission(BudgetAction.View, AbilitySubject.Budget)
  @ApiOperation({ summary: 'Retrieves the budgets paginated list.' })
  @ApiResponse({
    status: 200,
    description: 'The budgets have been successfully retrieved.',
    schema: {
      allOf: [
        { $ref: getSchemaPath(PaginatedResponseDto) },
        {
          properties: {
            data: {
              type: 'array',
              items: { $ref: getSchemaPath(BudgetResponseDto) },
            },
          },
        },
      ],
    },
  })
  public getBudgets(@Query() filterDTO: GetBudgetsQueryDto) {
    return this.budgetsApplication.getBudgets(filterDTO);
  }
}
