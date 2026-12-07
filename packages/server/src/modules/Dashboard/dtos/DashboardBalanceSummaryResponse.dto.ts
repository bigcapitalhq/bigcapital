import { ApiProperty } from '@nestjs/swagger';

export class DashboardBalanceSummaryResponseDto {
  @ApiProperty({ description: 'Total outstanding balance in base currency' })
  total: number;

  @ApiProperty({ description: 'Outstanding balance due today or later' })
  notYetDue: number;

  @ApiProperty({ description: 'Outstanding balance due before today' })
  overdue: number;

  @ApiProperty({
    description: 'Organization base currency code',
    example: 'USD',
  })
  currencyCode: string;

  @ApiProperty({ description: 'Balance date in the organization date format' })
  formattedAsDate: string;
}
