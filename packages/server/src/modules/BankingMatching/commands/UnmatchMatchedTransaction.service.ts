import { Inject, Injectable } from '@nestjs/common';
import { IBankTransactionUnmatchingEventPayload } from '../types';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '../../Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { MatchedBankTransaction } from '../models/MatchedBankTransaction';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { BankReconciliationTransaction } from '@/modules/BankingReconciliation/models/BankReconciliationTransaction';
import { ERRORS } from '@/modules/BankingReconciliation/constants';
import { ServiceError } from '@/modules/Items/ServiceError';

@Injectable()
export class UnmatchMatchedBankTransaction {
  /**
   * Provides tenant matches and the reconciliation links that protect them.
   */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,

    @Inject(MatchedBankTransaction.name)
    private readonly matchedBankTransactionModel: TenantModelProxy<
      typeof MatchedBankTransaction
    >,
    @Inject(BankReconciliationTransaction.name)
    private readonly reconciliationTransactionModel: TenantModelProxy<
      typeof BankReconciliationTransaction
    >,
  ) {}

  /**
   * Restores a feed entry once, provided none of its matches have been reconciled.
   */
  public unmatchMatchedTransaction(
    uncategorizedTransactionId: number,
  ): Promise<void> {
    return this.uow.withTransaction(async (trx) => {
      const matches = await this.matchedBankTransactionModel()
        .query(trx)
        .where({ uncategorizedTransactionId })
        .forUpdate()
        .throwIfNotFound();
      const reconciled = await this.reconciliationTransactionModel()
        .query(trx)
        .whereInComposite(
          ['referenceType', 'referenceId'],
          matches.map((match) => [match.referenceType, match.referenceId]),
        )
        .first();
      if (reconciled) {
        throw new ServiceError(
          ERRORS.BANK_RECONCILIATION_TRANSACTION_LOCKED,
          'Undo the reconciliation before unmatching this bank transaction.',
          { reconciliationId: reconciled.reconciliationId },
        );
      }

      await this.eventPublisher.emitAsync(events.bankMatch.onUnmatching, {
        uncategorizedTransactionId,
        trx,
      } as IBankTransactionUnmatchingEventPayload);

      await this.matchedBankTransactionModel()
        .query(trx)
        .where('uncategorizedTransactionId', uncategorizedTransactionId)
        .delete();

      await this.eventPublisher.emitAsync(events.bankMatch.onUnmatched, {
        uncategorizedTransactionId,
        trx,
      } as IBankTransactionUnmatchingEventPayload);
    });
  }
}
