import { ApiProperty, OmitType } from '@nestjs/swagger';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import {
  FinancialReportMetaDto,
  FinancialReportTotalDto,
  FinancialTableDataDto,
  FinancialTableRowDto,
} from '../../dtos/FinancialReportResponse.dto';
import { ExpensesByCategoryQueryDto } from './ExpensesByCategoryQuery.dto';

export class ExpenseCategoryTotalDto extends FinancialReportTotalDto {
  @ApiProperty({ description: 'Expense account ID' })
  id: number;

  @ApiProperty({ description: 'Expense account name' })
  category: string;
}

export class ExpensesByCategoryDataDto {
  @ApiProperty({ type: [ExpenseCategoryTotalDto] })
  categories: ExpenseCategoryTotalDto[];

  @ApiProperty()
  total: FinancialReportTotalDto;
}

export class ExpensesByCategoryMetaDto extends FinancialReportMetaDto {
  @ApiProperty()
  formattedDateRange: string;
}

export class ExpensesByCategoryQueryResponseDto extends ExpensesByCategoryQueryDto {
  @ApiProperty({
    description: 'Organization accounting basis',
    enum: AccountingBasis,
  })
  basis: AccountingBasis;
}

class ExpensesByCategoryBaseDto {
  @ApiProperty()
  query: ExpensesByCategoryQueryResponseDto;

  @ApiProperty()
  meta: ExpensesByCategoryMetaDto;
}

export class ExpensesByCategoryResponseDto extends ExpensesByCategoryBaseDto {
  @ApiProperty()
  data: ExpensesByCategoryDataDto;
}

export class ExpensesByCategoryTableRowDto extends OmitType(
  FinancialTableRowDto,
  ['id', 'meta', 'children'] as const,
) {
  @ApiProperty()
  id: string;
}

export class ExpensesByCategoryTableDataDto extends FinancialTableDataDto {
  @ApiProperty({ type: [ExpensesByCategoryTableRowDto] })
  rows: ExpensesByCategoryTableRowDto[];
}

export class ExpensesByCategoryTableResponseDto extends ExpensesByCategoryBaseDto {
  @ApiProperty()
  table: ExpensesByCategoryTableDataDto;
}
