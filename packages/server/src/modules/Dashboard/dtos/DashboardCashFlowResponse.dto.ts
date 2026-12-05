import { ApiProperty } from '@nestjs/swagger';

export class DashboardCashBalancePointDto {
  @ApiProperty({ format: 'date', description: 'Closing balance date' })
  date: string;

  @ApiProperty({ description: 'Closing cash balance in base currency' })
  balance: number;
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

  @ApiProperty({ description: 'Total cash received during the date range' })
  cashIn: number;

  @ApiProperty({ description: 'Total cash paid during the date range' })
  cashOut: number;

  @ApiProperty({ description: 'Cash received minus cash paid' })
  netChange: number;

  @ApiProperty({ type: [DashboardCashBalancePointDto] })
  history: DashboardCashBalancePointDto[];
}
