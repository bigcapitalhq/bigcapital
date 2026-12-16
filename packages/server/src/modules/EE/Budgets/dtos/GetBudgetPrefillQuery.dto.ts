import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { ToNumber } from '@/common/decorators/Validators';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { BudgetType } from '../types/Budgets.types';

export class GetBudgetPrefillQueryDto {
  @ApiProperty({
    description: 'Budget start date',
    example: '2024-01-01',
  })
  @IsDateString()
  fromDate: string;

  @ApiProperty({
    description: 'Budget end date',
    example: '2024-12-31',
  })
  @IsDateString()
  toDate: string;

  @ApiPropertyOptional({
    description:
      'The year to source actuals from, up to the budget start year. Defaults to the year before the budget start date.',
    example: 2023,
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(1900)
  sourceYear?: number;

  @ApiPropertyOptional({ enum: BudgetType })
  @IsOptional()
  @IsEnum(BudgetType)
  budgetType?: BudgetType;

  @ApiPropertyOptional({
    description: 'Accounting basis for the actuals.',
    enum: AccountingBasis,
  })
  @IsOptional()
  @IsEnum(AccountingBasis)
  basis?: AccountingBasis;
}
