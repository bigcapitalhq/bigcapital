import type { z } from 'zod/v4';
import type { bankStatementSchema } from './BankStatementExtraction.schema';

export type ExtractedBankStatement = z.infer<typeof bankStatementSchema>;
export type ExtractedBankStatementRow =
  ExtractedBankStatement['transactions'][number];

export interface NormalizedBankStatementRow {
  date: string | null;
  description: string | null;
  referenceNo: string | null;
  amount: number | null;
  balance: number | null;
  issues: string[];
  rawData: ExtractedBankStatementRow;
}

export interface NormalizedBankStatement {
  bankName: string | null;
  currencyCode: string | null;
  statementStartDate: string | null;
  statementEndDate: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
  transactions: NormalizedBankStatementRow[];
}
