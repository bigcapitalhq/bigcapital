import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class BudgetAccountDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  code: string;

  @ApiProperty()
  accountTypeLabel: string;

  @ApiProperty()
  rootType: string;
}

export class BudgetAccountTreeRowDto {
  @ApiProperty({ example: 'account:12' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ type: BudgetAccountDto })
  account?: BudgetAccountDto;

  @ApiProperty({ type: () => BudgetAccountTreeRowDto, isArray: true })
  children: BudgetAccountTreeRowDto[];
}

export class BudgetAccountsResponseDto {
  @ApiProperty({ type: [BudgetAccountTreeRowDto] })
  balanceSheet: BudgetAccountTreeRowDto[];

  @ApiProperty({ type: [BudgetAccountTreeRowDto] })
  profitAndLoss: BudgetAccountTreeRowDto[];

  @ApiProperty({
    description: 'Accounts available only to legacy mixed budgets.',
    type: [BudgetAccountTreeRowDto],
  })
  unclassifiedAccounts: BudgetAccountTreeRowDto[];
}
