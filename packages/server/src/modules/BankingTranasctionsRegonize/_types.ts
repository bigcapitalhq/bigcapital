import { Knex } from 'knex';
import { TenantJobPayload } from '@/interfaces/Tenant';

export interface RevertRecognizedTransactionsCriteria {
  batch?: string;
  accountId?: number;
  onlyUncategorized?: boolean;
}

export interface RecognizeTransactionsCriteria {
  batch?: string;
  accountId?: number;
}

export const RecognizeUncategorizedTransactionsJob =
  'recognize-uncategorized-transactions-job';
export const RecognizeUncategorizedTransactionsQueue =
  'recognize-uncategorized-transactions-queue';

export interface RecognizeUncategorizedTransactionsJobPayload
  extends TenantJobPayload {
  ruleId?: number;
  transactionsCriteria?: RevertRecognizedTransactionsCriteria;
  /**
   * When true, first reverts recognized transactions before recognizing again.
   * Used when a bank rule is edited to ensure transactions previously recognized
   * by lower-priority rules are re-evaluated against the updated rule.
   */
  shouldRevert?: boolean;
}

export interface IBankTransactionRecognizedEventPayload {
  ruleId?: number | Array<number>;
  uncategorizedTransactionIds: Array<number>;
  recognizedCount: number;
  trx?: Knex.Transaction;
}

export interface IBankTransactionRevertedEventPayload {
  ruleId?: number | Array<number>;
  uncategorizedTransactionIds: Array<number>;
  trx?: Knex.Transaction;
}
