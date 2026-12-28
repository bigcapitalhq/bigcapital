import { Knex } from 'knex';
import {
  ICashflowTransactionUncategorizedPayload,
  ICashflowTransactionUncategorizingPayload,
} from '../types/BankingCategorize.types';
import { validateTransactionShouldBeCategorized } from '../../BankingTransactions/utils';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { events } from '@/common/events/events';
import { UncategorizedBankTransaction } from '../../BankingTransactions/models/UncategorizedBankTransaction';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class UncategorizeBankTransactionService {
  /**
   * Connects the tenant feed and cashflow subscribers to a shared transaction.
   */
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /**
   * Restores all the feed rows that created one posting and returns their IDs.
   */
  public async uncategorize(
    uncategorizedTransactionId: number,
    trx?: Knex.Transaction,
  ): Promise<number[]> {
    return this.uow.withTransaction(
      async (trx: Knex.Transaction) => {
        const feed = this.uncategorizedBankTransactionModel();
        const source = await feed
          .query(trx)
          .findById(uncategorizedTransactionId)
          .throwIfNotFound();
        validateTransactionShouldBeCategorized(source);

        // Lock the whole group in the same order even when two requests select different rows.
        const oldUncategorizedTransactions = await feed
          .query(trx)
          .where({
            categorizeRefType: source.categorizeRefType,
            categorizeRefId: source.categorizeRefId,
          })
          .orderBy('id')
          .forUpdate();
        const oldMainUncategorizedTransaction =
          oldUncategorizedTransactions.find(
            (row) => row.id === uncategorizedTransactionId,
          );
        validateTransactionShouldBeCategorized(oldMainUncategorizedTransaction);
        const ids = oldUncategorizedTransactions.map((row) => row.id);

        await this.eventPublisher.emitAsync(
          events.cashflow.onTransactionUncategorizing,
          {
            uncategorizedTransactionId,
            oldUncategorizedTransactions,
            trx,
          } as ICashflowTransactionUncategorizingPayload,
        );

        await feed.query(trx).whereIn('id', ids).patch({
          categorized: false,
          categorizeRefId: null,
          categorizeRefType: null,
        });
        const uncategorizedTransactions = await feed
          .query(trx)
          .whereIn('id', ids);

        await this.eventPublisher.emitAsync(
          events.cashflow.onTransactionUncategorized,
          {
            uncategorizedTransactionId,
            oldMainUncategorizedTransaction,
            uncategorizedTransactions,
            oldUncategorizedTransactions,
            trx,
          } as ICashflowTransactionUncategorizedPayload,
        );
        return ids;
      },
      trx,
      IsolationLevel.READ_COMMITTED,
    );
  }
}
