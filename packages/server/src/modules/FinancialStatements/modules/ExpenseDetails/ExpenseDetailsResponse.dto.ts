import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  EXPENSE_DETAILS_COLUMN_KEYS,
  type ExpenseDetailsColumnKey,
} from '../../common/constants/tableColumnKeys';
import {
  FinancialReportMetaDto,
  FinancialTableColumnDto,
  FinancialTableRowDto,
} from '../../dtos/FinancialReportResponse.dto';
import { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';

export class ExpenseDetailsReferenceDto {
  @ApiProperty()
  referenceType: string;

  @ApiProperty()
  referenceId: number;
}

export class ExpenseDetailsEntryDto extends ExpenseDetailsReferenceDto {
  @ApiProperty({ description: 'Ledger entry ID' })
  id: number;

  @ApiProperty({ format: 'date' })
  date: string;

  @ApiProperty()
  transactionType: string;

  @ApiProperty({ type: String, nullable: true })
  transactionNumber: string | null;

  @ApiProperty({ type: String, nullable: true })
  referenceNumber: string | null;

  @ApiProperty()
  category: string;

  @ApiProperty({ type: String, nullable: true })
  paidThrough: string | null;

  @ApiProperty({
    description: 'Signed expense amount in the organization’s base currency',
  })
  amount: number;
}

export class ExpenseDetailsTypeDto {
  @ApiProperty()
  value: string;

  @ApiProperty()
  label: string;
}

export class ExpenseDetailsMetaDto extends FinancialReportMetaDto {
  @ApiProperty()
  formattedDateRange: string;
}

class ExpenseDetailsBaseResponseDto {
  @ApiProperty()
  meta: ExpenseDetailsMetaDto;

  @ApiProperty({ type: [ExpenseDetailsTypeDto] })
  transactionTypes: ExpenseDetailsTypeDto[];

  @ApiProperty({ type: ExpenseDetailsQueryDto })
  query: ExpenseDetailsQueryDto;
}

export class ExpenseDetailsResponseDto extends ExpenseDetailsBaseResponseDto {
  @ApiProperty({ type: [ExpenseDetailsEntryDto] })
  data: ExpenseDetailsEntryDto[];
}

export class ExpenseDetailsTableColumnDto extends FinancialTableColumnDto {
  @ApiProperty({ enum: Object.values(EXPENSE_DETAILS_COLUMN_KEYS) })
  key: ExpenseDetailsColumnKey;
}

export class ExpenseDetailsTableRowDto extends OmitType(FinancialTableRowDto, [
  'id',
  'meta',
  'children',
] as const) {
  @ApiProperty()
  id: string;

  @ApiPropertyOptional()
  meta?: ExpenseDetailsReferenceDto;
}

export class ExpenseDetailsTableDataDto {
  @ApiProperty({ type: [ExpenseDetailsTableColumnDto] })
  columns: ExpenseDetailsTableColumnDto[];

  @ApiProperty({ type: [ExpenseDetailsTableRowDto] })
  rows: ExpenseDetailsTableRowDto[];
}

export class ExpenseDetailsTableResponseDto extends ExpenseDetailsBaseResponseDto {
  @ApiProperty()
  table: ExpenseDetailsTableDataDto;
}
