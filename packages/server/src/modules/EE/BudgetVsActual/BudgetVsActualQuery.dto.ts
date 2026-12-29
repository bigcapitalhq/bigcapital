import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ToNumber } from '@/common/decorators/Validators';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { NumberFormatQueryDto } from '@/modules/BankingTransactions/dtos/NumberFormatQuery.dto';
import { parseBoolean } from '@/utils/parse-boolean';
import { FinancialSheetBranchesQueryDto } from '@/modules/FinancialStatements/dtos/FinancialSheetBranchesQuery.dto';
import { BudgetVsActualDisplayColumnsBy } from './BudgetVsActual.types';

export class BudgetVsActualQueryDto extends FinancialSheetBranchesQueryDto {
  @ApiProperty({ description: 'The budget id' })
  @IsNotEmpty()
  @IsInt()
  @ToNumber()
  budgetId: number;

  @ApiPropertyOptional({
    description:
      'Accounting basis for actuals (defaults to the organization setting)',
    enum: AccountingBasis,
  })
  @IsEnum(AccountingBasis)
  @IsOptional()
  basis?: AccountingBasis;

  @ApiPropertyOptional({
    description: 'Start date of the report (defaults to the budget start date)',
  })
  @IsDateString()
  @IsOptional()
  fromDate: string;

  @ApiPropertyOptional({
    description: 'End date of the report (defaults to the budget end date)',
  })
  @IsDateString()
  @IsOptional()
  toDate: string;

  @ValidateNested()
  @Type(() => NumberFormatQueryDto)
  @IsOptional()
  numberFormat: NumberFormatQueryDto;

  @IsEnum(['month', 'quarter', 'year'])
  @IsOptional()
  @ApiPropertyOptional({
    description: 'How to display the report columns',
    enum: ['month', 'quarter', 'year'],
  })
  displayColumnsBy: BudgetVsActualDisplayColumnsBy = 'month';

  @ApiPropertyOptional({
    description: 'Whether to display the difference amount column',
    default: false,
  })
  @IsBoolean()
  @Transform(({ value }) => parseBoolean(value, false))
  @IsOptional()
  showDifference: boolean = false;

  @ApiPropertyOptional({
    description: 'Whether to display the difference percentage column',
    default: false,
  })
  @IsBoolean()
  @Transform(({ value }) => parseBoolean(value, false))
  @IsOptional()
  showDifferencePercentage: boolean = false;

  @ApiPropertyOptional({
    description: 'Include accounts in the selected budget',
    default: false,
  })
  @IsBoolean()
  @Transform(({ value }) => parseBoolean(value, false))
  @IsOptional()
  budgetAccounts: boolean = false;

  @ApiPropertyOptional({
    description:
      'Include accounts with actual transactions. When both account filters are true, include accounts that match either filter.',
    default: false,
  })
  @IsBoolean()
  @Transform(({ value }) => parseBoolean(value, false))
  @IsOptional()
  noneTransactions: boolean = false;
}
