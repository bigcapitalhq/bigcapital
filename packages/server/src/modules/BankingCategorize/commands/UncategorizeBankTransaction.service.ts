import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { validateTransactionShouldBeCategorized } from '@/modules/BankingTransactions/utils';
import { ExcludeBankTransactionService } from '@/modules/BankingTransactionsExclude/commands/ExcludeBankTransaction.service';
import { ServiceError } from '@/modules/Items/ServiceError';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import type {
  ICashflowTransactionUncategorizedPayload,
  ICashflowTransactionUncategorizingPayload,
} from '../types/BankingCategorize.types';

@Injectable()
export class UncategorizeBankTransactionService {
  /**
   * Connects the tenant feed and cashflow subscribers to a shared transaction.
   */
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly exclude: ExcludeBankTransactionService,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransaction: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /** Read all sources of a posting, locking them only for a write. */
  public async postingRows(
    source: UncategorizedBankTransaction,
    trx?: Knex.Transaction,
  ) {
    // Lock the whole group in the same order even when two requests select different rows.
    const rows = this.uncategorizedBankTransaction()
      .query(trx)
      .where({
        categorizeRefType: source.categorizeRefType,
        categorizeRefId: source.categorizeRefId,
      })
      .orderBy('id');
    return trx ? rows.forUpdate() : rows;
  }

  /**
   * Restores all the feed rows that created one posting and returns their IDs.
   */
  public async uncategorize(
    uncategorizedTransactionId: number,
    trx?: Knex.Transaction,
  ): Promise<number[]> {
    return this.uow.withTransaction(
      /** Reject a manual undo if any source still needs review. */
      async (trx: Knex.Transaction) => {
        const source = await this.uncategorizedBankTransaction()
          .query(trx)
          .findById(uncategorizedTransactionId)
          .throwIfNotFound();
        validateTransactionShouldBeCategorized(source);

        const rows = await this.postingRows(source, trx);
        return this.reverseLockedGroup(
          uncategorizedTransactionId,
          rows,
          'undo',
          trx,
        );
      },
      trx,
      IsolationLevel.READ_COMMITTED,
    );
  }

  /** Reverse the exact rows locked by manual undo or by the bank review in this transaction. */
  public async reverseLockedGroup(
    uncategorizedTransactionId: number,
    rows: UncategorizedBankTransaction[],
    intent: 'undo' | 'applyBankUpdate',
    trx: Knex.Transaction,
  ): Promise<number[]> {
    const main = rows.find(
      /** Verify that the selected row still belongs to the locked group. */
      (row) => row.id === uncategorizedTransactionId,
    );
    validateTransactionShouldBeCategorized(main);
    const ids: number[] = [];
    for (const row of rows) {
      if (
        intent === 'undo' &&
        row.pendingBankUpdate &&
        !row.bankUpdateResolvedAt
      ) {
        throw new ServiceError(
          'BANK_UPDATE_REVIEW_REQUIRED',
          'Review the bank update before undoing this posting.',
        );
      }
      ids.push(row.id);
    }

    const payload = {
      uncategorizedTransactionId,
      oldUncategorizedTransactions: rows,
      trx,
    } satisfies ICashflowTransactionUncategorizingPayload;
    await this.eventPublisher.emitAsync(
      events.cashflow.onTransactionUncategorizing,
      payload,
    );

    const feed = this.uncategorizedBankTransaction();
    await feed.query(trx).whereIn('id', ids).patch({
      categorized: false,
      categorizeRefId: null,
      categorizeRefType: null,
    });
    const uncategorizedTransactions = await feed.query(trx).whereIn('id', ids);
    await this.eventPublisher.emitAsync(
      events.cashflow.onTransactionUncategorized,
      {
        ...payload,
        oldMainUncategorizedTransaction: main,
        uncategorizedTransactions,
      } satisfies ICashflowTransactionUncategorizedPayload,
    );

    // Undo restores the bank's latest values. Replacement preserves earlier Keep decisions.
    for (const row of rows) {
      const update = row.pendingBankUpdate;
      if (!update || (intent === 'applyBankUpdate' && row.bankUpdateResolvedAt))
        continue;

      await feed.query(trx).findById(row.id).patch({
        amount: update.amount,
        date: update.date,
        currencyCode: update.currencyCode,
        pendingBankUpdate: null,
        bankUpdateResolvedAt: null,
        bankUpdatedAt: null,
      });
      if (update.removed) {
        await this.exclude.excludeBankTransaction(row.id, trx);
      }
    }
    return ids;
  }
}
