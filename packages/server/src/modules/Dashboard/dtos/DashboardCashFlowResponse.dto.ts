import { ApiProperty } from '@nestjs/swagger';

export class DashboardCashBalancePointDto {
  @ApiProperty({ format: 'date', description: 'Cash balance date' })
  date: string;

  @ApiProperty({ description: 'Cash balance in base currency' })
  balance: number;

  @ApiProperty({ description: 'Localized date label for the chart axis' })
  formattedAxisDate: string;

  @ApiProperty({ description: 'Localized date label including the year' })
  formattedDate: string;

  @ApiProperty({ description: 'Formatted cash balance in base currency' })
  formattedBalance: string;
}

export class DashboardCashFlowResponseDto {
  @ApiProperty({ format: 'date' })
  fromDate: string;

  @ApiProperty({ format: 'date' })
  toDate: string;

  @ApiProperty({ description: 'Start date in the organization date format' })
  formattedFromDate: string;

  @ApiProperty({ description: 'End date in the organization date format' })
  formattedToDate: string;

  @ApiProperty({ description: 'Organization base currency code' })
  currencyCode: string;

  @ApiProperty({ description: 'Cash balance before the first day' })
  openingBalance: number;

  @ApiProperty({
    type: DashboardCashBalancePointDto,
    description: 'Opening cash balance and chart labels',
  })
  openingBalancePoint: DashboardCashBalancePointDto;

  @ApiProperty({ description: 'Total cash received during the date range' })
  cashIn: number;

  @ApiProperty({ description: 'Total cash paid during the date range' })
  cashOut: number;

  @ApiProperty({ description: 'Cash received minus cash paid' })
  netChange: number;

  @ApiProperty({ type: [DashboardCashBalancePointDto] })
  history: DashboardCashBalancePointDto[];
}
