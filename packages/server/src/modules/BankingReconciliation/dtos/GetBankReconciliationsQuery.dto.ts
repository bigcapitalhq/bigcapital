import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ToNumber } from '@/common/decorators/Validators';
import { BANK_RECONCILIATION_SORT_COLUMNS } from '../types/BankingReconciliation.types';

export class GetBankReconciliationsQueryDto {
  @ApiProperty({
    description: 'Bank account ID',
    required: true,
    type: Number,
    example: 1000,
  })
  @IsNotEmpty()
  @Type(() => Number)
  @IsInt()
  accountId: number;

  /**
   * Pagination is opt-in: when neither `page` nor `pageSize` is provided the
   * full reconciliation list is returned.
   */
  @ApiPropertyOptional({
    description: 'Page number (1-based), enables pagination',
    type: Number,
    example: 1,
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  page?: number;

  @ApiPropertyOptional({
    description: 'Number of items per page, enables pagination',
    type: Number,
    example: 20,
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  pageSize?: number;

  @ApiPropertyOptional({
    description: 'Column to sort by',
    type: String,
    enum: Object.keys(BANK_RECONCILIATION_SORT_COLUMNS),
    example: 'period',
  })
  @IsOptional()
  @IsString()
  @IsIn(Object.keys(BANK_RECONCILIATION_SORT_COLUMNS))
  columnSortBy?: string;

  @ApiPropertyOptional({
    description: 'Sort order (asc/desc)',
    type: String,
    enum: ['asc', 'desc'],
    example: 'desc',
  })
  @IsOptional()
  @IsIn(['asc', 'desc', 'ASC', 'DESC'])
  sortOrder?: 'asc' | 'desc' | 'ASC' | 'DESC';
}
