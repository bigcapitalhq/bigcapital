import { ApiProperty } from '@nestjs/swagger';
import type {
  ExtractedBankStatementRow,
  NormalizedBankStatement,
  NormalizedBankStatementRow,
} from '../BankStatementExtraction.types';

class BankStatementOCRCellsDto implements ExtractedBankStatementRow {
  @ApiProperty({ type: String, nullable: true })
  date: string | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  referenceNo: string | null;

  @ApiProperty({ type: String, nullable: true })
  deposit: string | null;

  @ApiProperty({ type: String, nullable: true })
  withdrawal: string | null;

  @ApiProperty({ type: String, nullable: true })
  credit: string | null;

  @ApiProperty({ type: String, nullable: true })
  debit: string | null;

  @ApiProperty({ type: String, nullable: true })
  amount: string | null;

  @ApiProperty({ type: String, nullable: true })
  balance: string | null;
}

export class BankStatementOCRTransactionDto
  implements NormalizedBankStatementRow
{
  @ApiProperty({ type: String, format: 'date', nullable: true })
  date: string | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  referenceNo: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Positive for deposits and negative for withdrawals. Unresolved amounts are null.',
  })
  amount: number | null;

  @ApiProperty({ type: Number, nullable: true })
  balance: number | null;

  @ApiProperty({ type: [String] })
  issues: string[];

  @ApiProperty({ type: BankStatementOCRCellsDto })
  rawData: ExtractedBankStatementRow;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'First cited page, starting at 1.',
  })
  pageNumber: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Lowest available confidence across populated cells, from 0 to 1.',
  })
  confidence: number | null;
}

class BankStatementOCRUsageDto {
  @ApiProperty({ type: Number, nullable: true })
  credits: number | null;

  @ApiProperty({ type: Number, nullable: true })
  extractCredits: number | null;

  @ApiProperty({ type: Number, nullable: true })
  parseCredits: number | null;
}

export class BankStatementOCRPreviewDto implements NormalizedBankStatement {
  @ApiProperty({ type: String, nullable: true })
  bankName: string | null;

  @ApiProperty({ type: String, nullable: true })
  currencyCode: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  statementStartDate: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  statementEndDate: string | null;

  @ApiProperty({ type: Number, nullable: true })
  openingBalance: number | null;

  @ApiProperty({ type: Number, nullable: true })
  closingBalance: number | null;

  @ApiProperty({ type: [BankStatementOCRTransactionDto] })
  transactions: BankStatementOCRTransactionDto[];

  @ApiProperty({ type: BankStatementOCRUsageDto, nullable: true })
  usage: BankStatementOCRUsageDto | null;
}
