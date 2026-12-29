import { Knex } from 'knex';
import {
  ICashflowTransactionCategorizedPayload,
  ICashflowTransactionUncategorizedPayload,
} from '../types/BankingTransactions.types';
import { OnEvent } from '@nestjs/event-emitter';
import { Inject, Injectable } from '@nestjs/common';
import { events } from '@/common/events/events';
import { Account } from '@/modules/Accounts/models/Account.model';
import { UncategorizedBankTransaction } from '../models/UncategorizedBankTransaction';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DecrementUncategorizedTransactionOnCategorizeSubscriber {
  /**
   * Provides the tenant accounts whose feed counts change.
   */
  constructor(
    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
  ) {}

  /**
   * Updates each account once and lets any failed update abort the posting.
   */
  private async adjustCounts(
    rows: UncategorizedBankTransaction[],
    change: 1 | -1,
    trx: Knex.Transaction,
  ) {
    const changes = new Map<number, number>();
    for (const row of rows) {
      if (row.isPending) continue;
      changes.set(row.accountId, (changes.get(row.accountId) ?? 0) + change);
    }
    for (const [accountId, delta] of changes) {
      await this.accountModel()
        .query(trx)
        .findById(accountId)
        .increment('uncategorizedTransactions', delta);
    }
  }

  /**
   * Removes categorized rows from the outstanding feed count.
   */
  @OnEvent(events.cashflow.onTransactionCategorized, { suppressErrors: false })
  public async decrementUnCategorizedTransactionsOnCategorized({
    uncategorizedTransactions,
    trx,
  }: ICashflowTransactionCategorizedPayload) {
    await this.adjustCounts(uncategorizedTransactions, -1, trx);
  }

  /**
   * Counts every feed row restored by reversing the posting.
   */
  @OnEvent(events.cashflow.onTransactionUncategorized, {
    suppressErrors: false,
  })
  public async incrementUnCategorizedTransactionsOnUncategorized({
    uncategorizedTransactions,
    trx,
  }: ICashflowTransactionUncategorizedPayload) {
    await this.adjustCounts(uncategorizedTransactions, 1, trx);
  }

  /**
   * Increments uncategorized transactions count once creating a new transaction.
   * @param {ICommandCashflowCreatedPayload} payload -
   */
  @OnEvent(events.cashflow.onTransactionUncategorizedCreated, {
    suppressErrors: false,
  })
  public async incrementUncategoirzedTransactionsOnCreated({
    uncategorizedTransaction,
    trx,
  }: any) {
    if (!uncategorizedTransaction.accountId) return;

    // Cannot continue if the transaction is still pending.
    if (uncategorizedTransaction.isPending) return;

    await this.accountModel()
      .query(trx)
      .findById(uncategorizedTransaction.accountId)
      .increment('uncategorizedTransactions', 1);
  }
}
