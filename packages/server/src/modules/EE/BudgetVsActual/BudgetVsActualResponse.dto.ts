import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, ValidateNested } from 'class-validator';
import { FinancialTableDataDto } from '@/modules/FinancialStatements/dtos/FinancialReportResponse.dto';
import { BUDGET_VS_ACTUAL_ROW_TYPE } from './constants';

export class BudgetVsActualCellDto {
  @ApiProperty({ description: 'Budgeted amount', example: 1000 })
  budget: number;

  @ApiProperty({
    description: 'Formatted budgeted amount',
    example: '$1,000.00',
  })
  formattedBudget: string;

  @ApiProperty({ description: 'Actual amount', example: 800 })
  actual: number;

  @ApiProperty({ description: 'Formatted actual amount', example: '$800.00' })
  formattedActual: string;

  @ApiProperty({
    description: 'Difference amount (actual - budget)',
    example: 9000,
  })
  difference: number;

  @ApiProperty({
    description: 'Formatted difference amount',
    example: '$9,000.00',
  })
  formattedDifference: string;

  @ApiProperty({
    description:
      'Difference divided by the budget, or null when the budget is zero',
    type: Number,
    nullable: true,
    example: 0.06,
  })
  differencePercentage: number | null;

  @ApiProperty({
    description:
      'Formatted difference percentage, empty when the budget is zero',
    example: '%6.00',
  })
  formattedDifferencePercentage: string;
}

export class BudgetVsActualPeriodDto {
  @ApiProperty({ description: 'Period key', example: '2024-01' })
  key: string;

  @ApiProperty({ description: 'Period label', example: 'Jan 2024' })
  label: string;

  @ApiProperty({ description: 'Period from date', example: '2024-01-01' })
  fromDate: Date;

  @ApiProperty({ description: 'Period to date', example: '2024-01-31' })
  toDate: Date;
}

export class BudgetVsActualAccountRowDto {
  @ApiProperty({ description: 'Account ID', example: 1 })
  accountId: number;

  @ApiProperty({ description: 'Account code', example: '4000' })
  accountCode: string;

  @ApiProperty({ description: 'Account name', example: 'Sales' })
  accountName: string;

  @ApiProperty({ description: 'Account type', example: 'income' })
  accountType: string;

  @ApiProperty({
    description: 'Period cells',
    type: [BudgetVsActualCellDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BudgetVsActualCellDto)
  cells: BudgetVsActualCellDto[];

  @ApiProperty({ description: 'Total cell', type: BudgetVsActualCellDto })
  total: BudgetVsActualCellDto;
}

export class BudgetVsActualStatementRowDto {
  @ApiProperty({ description: 'Statement row identifier' })
  id: string;

  @ApiProperty({ description: 'Statement row label' })
  name: string;

  @ApiProperty({ enum: BUDGET_VS_ACTUAL_ROW_TYPE })
  nodeType: BUDGET_VS_ACTUAL_ROW_TYPE;

  @ApiPropertyOptional({ description: 'Account ID for account rows' })
  accountId?: number;

  @ApiProperty({ description: 'Period cells', type: [BudgetVsActualCellDto] })
  cells: BudgetVsActualCellDto[];

  @ApiProperty({ description: 'Total cell', type: BudgetVsActualCellDto })
  total: BudgetVsActualCellDto;

  @ApiPropertyOptional({
    description: 'Child statement rows',
    type: () => [BudgetVsActualStatementRowDto],
  })
  children?: BudgetVsActualStatementRowDto[];
}

export class BudgetVsActualReportDataDto {
  @ApiProperty({
    description: 'The report date periods',
    type: [BudgetVsActualPeriodDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BudgetVsActualPeriodDto)
  periods: BudgetVsActualPeriodDto[];

  @ApiProperty({
    description: 'The report accounts',
    type: [BudgetVsActualAccountRowDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BudgetVsActualAccountRowDto)
  accounts: BudgetVsActualAccountRowDto[];

  @ApiPropertyOptional({ description: 'The report totals' })
  totals: any;

  @ApiPropertyOptional({
    description:
      'Statement hierarchy for Profit & Loss and Balance Sheet budgets',
    type: [BudgetVsActualStatementRowDto],
  })
  rows?: BudgetVsActualStatementRowDto[];
}

export class BudgetVsActualResponseDto {
  @ApiProperty({ description: 'The report data' })
  data: BudgetVsActualReportDataDto;

  @ApiPropertyOptional({ description: 'The report query' })
  query: any;

  @ApiPropertyOptional({ description: 'The report meta' })
  meta: any;
}

export class BudgetVsActualTableResponseDto {
  @ApiProperty({ description: 'The report table columns and rows' })
  table: FinancialTableDataDto;

  @ApiPropertyOptional({ description: 'The report query' })
  query: any;

  @ApiPropertyOptional({ description: 'The report meta' })
  meta: any;
}
