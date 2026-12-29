import { ApiProperty, OmitType } from '@nestjs/swagger';
import {
  BankStatementOCRPreviewDto,
  BankStatementOCRTransactionDto,
} from './BankStatementOCRPreview.dto';
import {
  BankStatementImport,
  BankStatementImportStatus,
  statementScanErrors,
} from '../models/BankStatementImport';
import type { BankStatementImportRow } from '../models/BankStatementImportRow';
import type { validateStatement } from '../BankStatementValidation';

type Review = ReturnType<typeof validateStatement>;
type ScanErrorCode = keyof typeof statementScanErrors;
const scanErrorCodes = Object.keys(statementScanErrors) as ScanErrorCode[];

export class BankStatementDraftDto extends OmitType(
  BankStatementOCRPreviewDto,
  ['transactions'] as const,
) {
  @ApiProperty()
  id: number;

  @ApiProperty()
  accountId: number;

  @ApiProperty()
  fileName: string;

  @ApiProperty({
    description:
      'The same user already uploaded this file for this bank account within the retention period.',
  })
  isRepeatedFile: boolean;

  @ApiProperty({ enum: BankStatementImportStatus })
  status: BankStatementImportStatus;

  @ApiProperty()
  rowCount: number;

  @ApiProperty()
  revision: number;

  @ApiProperty({ type: String, nullable: true })
  batch: string | null;

  @ApiProperty({ type: Date, nullable: true })
  postedAt: Date | null;

  @ApiProperty()
  postedCount: number;

  @ApiProperty({
    type: String,
    enum: scanErrorCodes,
    nullable: true,
    description:
      'Stable identifier for a known scan failure, for localization.',
  })
  errorCode: ScanErrorCode | null;

  @ApiProperty({ type: String, nullable: true })
  errorMessage: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  expiresAt: Date;

  /** Exposes polling fields without disclosing storage keys, hashes or provider identifiers. */
  static from(draft: BankStatementImport): BankStatementDraftDto {
    return {
      id: draft.id,
      accountId: draft.accountId,
      fileName: draft.fileName,
      isRepeatedFile: Boolean(draft.isRepeatedFile),
      status: draft.status,
      batch: draft.batch,
      postedAt: draft.postedAt,
      postedCount: draft.posting?.postedCount ?? 0,
      rowCount: draft.rowCount,
      revision: draft.revision,
      errorCode:
        scanErrorCodes.find(
          /** Recognize failures recorded before the API exposed error codes. */
          (code) => statementScanErrors[code] === draft.errorMessage,
        ) ?? null,
      errorMessage: draft.errorMessage,
      createdAt: draft.createdAt,
      expiresAt: draft.expiresAt,
      bankName: draft.bankName,
      currencyCode: draft.currencyCode,
      statementStartDate: draft.statementStartDate,
      statementEndDate: draft.statementEndDate,
      openingBalance: draft.openingBalance,
      closingBalance: draft.closingBalance,
      usage: draft.usage,
    };
  }
}

class BankStatementDraftRowDto extends BankStatementOCRTransactionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  rowIndex: number;

  @ApiProperty()
  isExcluded: boolean;

  @ApiProperty()
  isDuplicate: boolean;

  @ApiProperty({ type: [String] })
  duplicateReasons: string[];

  @ApiProperty({
    description:
      'Included by default after exclusions and duplicate detection.',
  })
  isSelected: boolean;

  @ApiProperty({ type: [String] })
  validationErrors: string[];

  @ApiProperty({ type: [String] })
  warnings: string[];

  /** Keeps review data separate from internal database attributes. */
  static from(
    row: BankStatementImportRow,
    review: Review['rows'][number],
  ): BankStatementDraftRowDto {
    return {
      ...review,
      rowIndex: row.rowIndex,
      isExcluded: row.isExcluded,
      date: row.date,
      description: row.description,
      referenceNo: row.referenceNo,
      amount: row.amount,
      balance: row.balance,
      issues: row.issues,
      rawData: row.rawData,
      confidence: row.confidence,
      pageNumber: row.pageNumber,
    };
  }
}

class BankStatementReviewSummaryDto {
  @ApiProperty()
  totalDeposits: number;

  @ApiProperty()
  totalWithdrawals: number;

  @ApiProperty()
  selectedCount: number;

  @ApiProperty()
  skippedCount: number;

  @ApiProperty()
  duplicateCount: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Opening balance plus all corrected rows minus closing balance, including skipped rows.',
  })
  balanceDifference: number | null;

  @ApiProperty({ type: [String] })
  errors: string[];

  @ApiProperty({ type: [String] })
  warnings: string[];

  @ApiProperty()
  canPost: boolean;
}

export class BankStatementDraftRowsDto {
  @ApiProperty()
  revision: number;

  @ApiProperty({ type: [BankStatementDraftRowDto] })
  rows: BankStatementDraftRowDto[];

  @ApiProperty({ type: BankStatementReviewSummaryDto })
  summary: BankStatementReviewSummaryDto;

  /** Returns the revision paired with the exact set of review rows it describes. */
  static from(
    revision: number,
    rows: BankStatementImportRow[],
    review: Review,
  ): BankStatementDraftRowsDto {
    return {
      revision,
      summary: review.summary,
      rows: rows.map(
        /** Pair the validation result with the same row in statement order. */
        (row, index) => BankStatementDraftRowDto.from(row, review.rows[index]),
      ),
    };
  }
}
