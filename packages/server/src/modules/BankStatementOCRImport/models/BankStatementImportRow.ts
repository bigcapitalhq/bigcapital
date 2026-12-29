import { BaseModel } from '@/models/Model';
import type { ExtractedBankStatementRow } from '../BankStatementExtraction.types';

/** Preserves each statement row's extracted cells alongside its review values. */
export class BankStatementImportRow extends BaseModel {
  importId: number;
  transactionId: number | null;
  rowIndex: number;
  date: string | null;
  description: string | null;
  referenceNo: string | null;
  amount: number | null;
  balance: number | null;
  rawData: ExtractedBankStatementRow;
  issues: string[];
  pageNumber: number | null;
  confidence: number | null;
  isExcluded: boolean;
  createdAt: Date;
  updatedAt: Date;

  /** Identifies the tenant's statement review rows. */
  static get tableName() {
    return 'bank_statement_import_rows';
  }

  /** Restores cell values and review codes from MariaDB JSON columns. */
  static get jsonAttributes() {
    return ['rawData', 'issues'];
  }

  /** Tracks extraction and subsequent edits to this row. */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /** Converts MariaDB's numeric exclusion flag into a review boolean. */
  $parseDatabaseJson(json: Record<string, unknown>) {
    const parsed = super.$parseDatabaseJson(json);
    if (parsed.isExcluded !== undefined) {
      parsed.isExcluded = Boolean(parsed.isExcluded);
    }
    return parsed;
  }
}
