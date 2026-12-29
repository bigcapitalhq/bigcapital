import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { DashboardDateRangeQueryDto } from './DashboardDateRangeQuery.dto';

export enum DashboardComparison {
  PreviousPeriod = 'previous_period',
  PreviousWeek = 'previous_week',
  PreviousMonth = 'previous_month',
  PreviousYear = 'previous_year',
}

export class DashboardNetProfitQueryDto extends DashboardDateRangeQueryDto {
  @ApiPropertyOptional({
    enum: DashboardComparison,
    default: DashboardComparison.PreviousPeriod,
    description:
      'Shift the selected dates back by their duration, one week, one month, or one year',
  })
  @IsOptional()
  @IsEnum(DashboardComparison)
  comparison?: DashboardComparison;
}
