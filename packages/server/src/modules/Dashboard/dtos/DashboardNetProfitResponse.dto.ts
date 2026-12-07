import { ApiProperty } from '@nestjs/swagger';

export class DashboardNetProfitPointDto {
  @ApiProperty({ format: 'date', description: 'First day of the month' })
  date: string;

  @ApiProperty({
    description: 'Net profit for the month within the selected dates',
  })
  amount: number;
}

export class DashboardNetProfitResponseDto {
  @ApiProperty({ description: 'Net profit or loss for the selected dates' })
  current: number;

  @ApiProperty({ description: 'Net profit or loss for the comparison dates' })
  previous: number;

  @ApiProperty({ description: 'Organization base currency code' })
  currencyCode: string;

  @ApiProperty({ format: 'date' })
  comparisonFromDate: string;

  @ApiProperty({ format: 'date' })
  comparisonToDate: string;

  @ApiProperty({ type: [DashboardNetProfitPointDto] })
  history: DashboardNetProfitPointDto[];
}
