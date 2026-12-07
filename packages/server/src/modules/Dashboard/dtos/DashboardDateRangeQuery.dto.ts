import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, Matches } from 'class-validator';

export class DashboardDateRangeQueryDto {
  @ApiProperty({ description: 'First ledger date, inclusive', format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate: string;

  @ApiProperty({ description: 'Last ledger date, inclusive', format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate: string;
}
