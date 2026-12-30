import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { BankStatementImportStatus } from '../models/BankStatementImport';

export class PostBankStatementDto {
  static readonly forbidNonWhitelisted = true;
  static readonly redactValidationValues = true;

  @ApiProperty({
    description: 'The exact draft revision reviewed by the uploader.',
  })
  @IsInt()
  @Min(1)
  revision: number;

  @ApiPropertyOptional({
    type: [Number],
    uniqueItems: true,
    description:
      'Include these suspected duplicate rows. Other duplicates are skipped.',
  })
  @ValidateIf(
    /** Only an omitted list defaults to no confirmations. */
    (_, value) => value !== undefined,
  )
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(4294967295, { each: true })
  confirmedDuplicateRowIds?: number[];
}

class PostedStatementTransactionDto {
  @ApiProperty()
  rowId: number;

  @ApiProperty()
  transactionId: number;
}

export class BankStatementReceiptDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  accountId: number;

  @ApiProperty()
  revision: number;

  @ApiProperty({ enum: [BankStatementImportStatus.Posted] })
  status: BankStatementImportStatus.Posted;

  @ApiProperty()
  batch: string;

  @ApiProperty()
  postedAt: Date;

  @ApiProperty()
  postedCount: number;

  @ApiProperty()
  skippedCount: number;

  @ApiProperty()
  totalDeposits: number;

  @ApiProperty()
  totalWithdrawals: number;

  @ApiProperty({ type: [PostedStatementTransactionDto] })
  transactions: PostedStatementTransactionDto[];
}
