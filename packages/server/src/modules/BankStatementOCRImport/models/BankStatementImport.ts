import { Model, type QueryBuilder } from 'objection';
import { BaseModel } from '@/models/Model';
import type { BankStatementOCRPreviewDto } from '../dtos/BankStatementOCRPreview.dto';
import { BankStatementImportRow } from './BankStatementImportRow';

export enum BankStatementImportStatus {
  Uploaded = 'uploaded',
  Queued = 'queued',
  Scanning = 'scanning',
  Ready = 'ready',
  Posted = 'posted',
  Failed = 'failed',
  Cancelled = 'cancelled',
  Expired = 'expired',
}

/** Keep the persisted messages stable so older drafts resolve to the same localization codes. */
export const statementScanErrors = {
  QUEUE_FAILED: 'Could not queue scan. Retry the statement.',
  SCAN_FAILED:
    'Could not scan the statement. Check the document before retrying.',
  SAVE_SCAN_FAILED: 'Could not save the extracted statement. Retry the scan.',
} as const;

/** The committed totals and decisions remain stable even if the bank feed later changes. */
export interface StatementPosting {
  postedCount: number;
  skippedCount: number;
  totalDeposits: number;
  totalWithdrawals: number;
  confirmedDuplicateRowIds: number[];
}

/** Tracks a tenant's bank statement through extraction, review and cleanup. */
export class BankStatementImport extends BaseModel {
  accountId: number;
  userId: number;
  fileName: string;
  fileKey: string | null;
  mimeType: string;
  fileHash: string;
  isRepeatedFile: boolean;
  batch: string | null;
  postedAt: Date | null;
  posting: StatementPosting | null;
  status: BankStatementImportStatus;
  attempt: number;
  revision: number;
  providerFileId: string | null;
  providerJobId: string | null;
  submittedAt: Date | null;
  bankName: string | null;
  currencyCode: string | null;
  statementStartDate: string | null;
  statementEndDate: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
  usage: BankStatementOCRPreviewDto['usage'];
  errorMessage: string | null;
  rowCount: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  rows?: BankStatementImportRow[];

  /** Identifies the tenant's scan records. */
  static get tableName() {
    return 'bank_statement_imports';
  }

  /** Serializes provider credit usage and the immutable posting summary as JSON. */
  static get jsonAttributes() {
    return ['usage', 'posting'];
  }

  /** Tracks creation and the last change to this draft. */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /** Loads the extracted rows in the order printed on the statement. */
  static get relationMappings() {
    return {
      rows: {
        relation: Model.HasManyRelation,
        modelClass: BankStatementImportRow,
        join: {
          from: 'bank_statement_imports.id',
          to: 'bank_statement_import_rows.importId',
        },
        /** Uses the original position even when dates repeat or are missing. */
        modify(query: QueryBuilder<BankStatementImportRow>) {
          query.orderBy('rowIndex');
        },
      },
    };
  }
}
