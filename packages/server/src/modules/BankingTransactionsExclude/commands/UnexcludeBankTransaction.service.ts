import { Knex } from 'knex';
import {
  validateTransactionNotCategorized,
  validateTransactionShouldBeExcluded,
} from './utils';
import {
  IBankTransactionUnexcludedEventPayload,
  IBankTransactionUnexcludingEventPayload,
} from '../types/BankTransactionsExclude.types';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable } from '@nestjs/common';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class UnexcludeBankTransactionService {
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /**
   * Restores the excluded bank transaction and updates its account count.
   * @param {number} uncategorizedTransactionId - The bank transaction to restore.
   * @returns {Promise<void>}
   */
  public async unexcludeBankTransaction(
    uncategorizedTransactionId: number,
  ): Promise<void> {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const oldUncategorizedTransaction =
        await this.uncategorizedBankTransactionModel()
          .query(trx)
          .findById(uncategorizedTransactionId)
          .forUpdate()
          .throwIfNotFound();

      // Only an excluded transaction can be restored.
      validateTransactionShouldBeExcluded(oldUncategorizedTransaction);

      // Validate the transaction shouldn't be categorized.
      validateTransactionNotCategorized(oldUncategorizedTransaction);

      await this.eventEmitter.emitAsync(events.bankTransactions.onUnexcluding, {
        uncategorizedTransactionId,
        uncategorizedTransaction: oldUncategorizedTransaction,
        trx,
      } as IBankTransactionUnexcludingEventPayload);

      await this.uncategorizedBankTransactionModel()
        .query(trx)
        .findById(uncategorizedTransactionId)
        .patch({
          excludedAt: null,
        });

      await this.eventEmitter.emitAsync(events.bankTransactions.onUnexcluded, {
        uncategorizedTransactionId,
        uncategorizedTransaction: oldUncategorizedTransaction,
        trx,
      } as IBankTransactionUnexcludedEventPayload);
    });
  }
}
