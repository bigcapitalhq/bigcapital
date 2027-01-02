import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsDateString,
  IsBoolean,
  ValidateNested,
  IsArray,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { FinancialSheetBranchesQueryDto } from '../../dtos/FinancialSheetBranchesQuery.dto';
import { ToNumber } from '@/common/decorators/Validators';
import { NumberFormatQueryDto } from '@/modules/BankingTransactions/dtos/NumberFormatQuery.dto';
import { parseBoolean } from '@/utils/parse-boolean';

export class ARAgingSummaryQueryDto extends FinancialSheetBranchesQueryDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsOptional()
  @ApiPropertyOptional({
    description: 'The date as of which the A/R aging summary is calculated',
    example: '2024-06-01',
  })
  asDate: Date | string;

  @ToNumber()
  @IsInt()
  @Min(1)
  @Max(500)
  @IsOptional()
  @ApiPropertyOptional({
    description: 'Number of days before the aging period starts',
    example: 30,
  })
  agingDaysBefore: number;

  @ToNumber()
  @IsInt()
  @Min(1)
  @Max(12)
  @IsOptional()
  @ApiPropertyOptional({
    description: 'Number of aging periods to calculate',
    example: 4,
  })
  agingPeriods: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => NumberFormatQueryDto)
  numberFormat: NumberFormatQueryDto;

  @Transform(({ value }) => parseBoolean(value, false))
  @IsBoolean()
  @IsOptional()
  @ApiPropertyOptional({
    description: 'Whether to exclude zero values',
    example: false,
  })
  noneZero: boolean;

  @IsArray()
  @IsOptional()
  @ApiPropertyOptional({
    description: 'Array of customer IDs to include',
    example: [1, 2, 3],
  })
  customersIds: number[];
}
