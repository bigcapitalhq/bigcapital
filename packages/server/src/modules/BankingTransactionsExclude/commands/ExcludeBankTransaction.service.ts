import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import {
  validateTransactionNotCategorized,
  validateTransactionNotExcluded,
} from './utils';
import {
  IBankTransactionExcludedEventPayload,
  IBankTransactionExcludingEventPayload,
} from '../types/BankTransactionsExclude.types';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class ExcludeBankTransactionService {
  constructor(
    @Inject(UncategorizedBankTransaction.name)
    private uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,

    private uow: UnitOfWork,
    private eventEmitter: EventEmitter2,
  ) {}

  /**
   * Marks the given bank transaction as excluded.
   * @param {number} uncategorizedTransactionId - Uncategorized bank transaction identifier.
   * @param trx - Share the review transaction when the bank removed this row.
   * @returns {Promise<void>}
   */
  public async excludeBankTransaction(
    uncategorizedTransactionId: number,
    trx?: Knex.Transaction,
  ) {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const oldUncategorizedTransaction =
        await this.uncategorizedBankTransactionModel()
          .query(trx)
          .findById(uncategorizedTransactionId)
          .forUpdate()
          .throwIfNotFound();

      // Validate the transaction shouldn't be excluded.
      validateTransactionNotExcluded(oldUncategorizedTransaction);

      // Validate the transaction shouldn't be categorized.
      validateTransactionNotCategorized(oldUncategorizedTransaction);

      await this.eventEmitter.emitAsync(events.bankTransactions.onExcluding, {
        uncategorizedTransactionId,
        uncategorizedTransaction: oldUncategorizedTransaction,
        trx,
      } as IBankTransactionExcludingEventPayload);

      await this.uncategorizedBankTransactionModel()
        .query(trx)
        .findById(uncategorizedTransactionId)
        .patch({
          excludedAt: new Date(),
        });

      await this.eventEmitter.emitAsync(events.bankTransactions.onExcluded, {
        uncategorizedTransactionId,
        uncategorizedTransaction: oldUncategorizedTransaction,
        trx,
      } as IBankTransactionExcludedEventPayload);
    }, trx);
  }
}
