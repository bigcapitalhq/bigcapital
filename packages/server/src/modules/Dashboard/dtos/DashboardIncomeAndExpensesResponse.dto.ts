import { ApiProperty } from '@nestjs/swagger';

export class DashboardIncomeAndExpensesPointDto {
  @ApiProperty({ format: 'date', description: 'First day of the month' })
  date: string;

  @ApiProperty({
    description: 'Income for the month within the selected dates',
  })
  income: number;

  @ApiProperty({
    description: 'Expenses for the month within the selected dates',
  })
  expenses: number;
}

export class DashboardIncomeAndExpensesResponseDto {
  @ApiProperty({ description: 'Organization base currency code' })
  currencyCode: string;

  @ApiProperty({ description: 'Total income for the selected dates' })
  income: number;

  @ApiProperty({ description: 'Total expenses for the selected dates' })
  expenses: number;

  @ApiProperty({ type: [DashboardIncomeAndExpensesPointDto] })
  history: DashboardIncomeAndExpensesPointDto[];
}
