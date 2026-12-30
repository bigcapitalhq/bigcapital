import type { Knex } from 'knex';
import { GetMatchedTransactionsByType } from './GetMatchedTransactionsByType';
import { GetMatchedTransactionCashflowTransformer } from './GetMatchedTransactionCashflowTransformer';
import { GetMatchedTransactionsFilter } from '../types';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class GetMatchedTransactionsByCashflow extends GetMatchedTransactionsByType {
  constructor(
    private readonly transformer: TransformerInjectable,

    @Inject(BankTransaction.name)
    private readonly bankTransactionModel: TenantModelProxy<
      typeof BankTransaction
    >,
  ) {
    super();
  }

  /**
   * Only posted manual cashflows without a reconciliation can be matched.
   */
  private availableCashflows(trx?: Knex.Transaction) {
    const cashflows = this.bankTransactionModel();
    return cashflows
      .query(trx)
      .modify('published')
      .modify('notCategorized')
      .whereNotExists(cashflows.relatedQuery('matchedBankTransaction', trx))
      .whereNotExists(
        cashflows.relatedQuery('reconciliationTransactions', trx),
      );
  }

  /**
   * Lists cashflows eligible for a bank feed match in the requested period.
   */
  async getMatchedTransactions(
    filter: Partial<GetMatchedTransactionsFilter>,
    trx?: Knex.Transaction,
  ) {
    const query = this.availableCashflows(trx);
    if (filter.accountId) query.where('cashflowAccountId', filter.accountId);
    if (filter.fromDate) query.where('date', '>=', filter.fromDate);
    if (filter.toDate) query.where('date', '<=', filter.toDate);

    return this.transformer.transform(
      await query.orderBy('date', 'DESC'),
      new GetMatchedTransactionCashflowTransformer(),
    );
  }

  /**
   * Locks the selected cashflow so a concurrent delete cannot orphan the match.
   */
  async getMatchedTransaction(transactionId: number, trx?: Knex.Transaction) {
    const query = this.availableCashflows(trx).findById(transactionId);
    if (trx) query.forUpdate();
    return this.transformer.transform(
      await query.throwIfNotFound(),
      new GetMatchedTransactionCashflowTransformer(),
    );
  }
}
