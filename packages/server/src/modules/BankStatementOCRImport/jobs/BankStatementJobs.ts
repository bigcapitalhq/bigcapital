export const statementQueue = 'bank-statement-ocr';

/** Redis carries identifiers only, so document contents stay in tenant storage. */
export interface StatementJob {
  organizationId: string;
  userId: number;
  importId: number;
  attempt: number;
}
