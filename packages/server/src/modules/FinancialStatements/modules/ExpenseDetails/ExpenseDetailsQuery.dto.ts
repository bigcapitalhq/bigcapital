import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';

export class ExpenseDetailsQueryDto {
  @ApiPropertyOptional({
    description: 'First transaction date, inclusive',
    format: 'date',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate?: string;

  @ApiPropertyOptional({
    description: 'Last transaction date, inclusive',
    format: 'date',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate?: string;

  @ApiPropertyOptional({
    description: 'Transaction type from the report’s filter options',
    example: 'Expense',
  })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  transactionType?: string;
}
