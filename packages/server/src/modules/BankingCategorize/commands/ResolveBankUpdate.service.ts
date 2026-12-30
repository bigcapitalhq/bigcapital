import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import { reconciliationLockedError } from '@/modules/BankingReconciliation/reconciliationLockedError';
import { CommandBankTransactionValidator } from '@/modules/BankingTransactions/commands/CommandCasflowValidator.service';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { ServiceError } from '@/modules/Items/ServiceError';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { FinancialTransactionLocking } from '@/modules/TransactionsLocking/guards/FinancialTransactionLockingGuard';
import { ERRORS } from '@/modules/TransactionsLocking/constants';
import type { ResolveBankUpdateDto } from '../dtos/BankUpdate.dto';
import type { CategorizeBankTransactionDto } from '../dtos/CategorizeBankTransaction.dto';
import {
  type BankUpdateReviewContext,
  ReviewBankUpdateService,
} from '../queries/ReviewBankUpdate.service';
import type { BankUpdateResolved } from '../types/BankingCategorize.types';
import { CategorizeBankTransaction } from './CategorizeBankTransaction';
import { UncategorizeBankTransactionService } from './UncategorizeBankTransaction.service';

@Injectable()
export class ResolveBankUpdateService {
  /** Reuses the normal reversal, exclusion and posting paths within one tenant transaction. */
  constructor(
    private readonly reviews: ReviewBankUpdateService,
    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransaction: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
    private readonly unitOfWork: UnitOfWork,
    private readonly financialLocks: FinancialTransactionLocking,
    private readonly uncategorizeBankTransaction: UncategorizeBankTransactionService,
    private readonly categorizeBankTransaction: CategorizeBankTransaction,
    private readonly bankTransactionValidator: CommandBankTransactionValidator,
    private readonly eventPublisher: EventEmitter2,
  ) {}

  /** Commit one acknowledgement or replacement only for the exact versions the user reviewed. */
  public resolve(
    uncategorizedTransactionId: number,
    decision: ResolveBankUpdateDto,
  ): Promise<void> {
    return this.unitOfWork.withTransaction(
      /** Serialize competing reviews, syncs and manual undo on the original feed rows. */
      async (trx) => {
        const lockedGroup = await this.reviews.lockForResolution(
          uncategorizedTransactionId,
          decision,
          trx,
        );
        const replacementPostingId = await this.executeDecision(
          lockedGroup,
          decision,
          trx,
        );
        await this.publishResolution(
          lockedGroup.review,
          decision.action,
          replacementPostingId,
          trx,
        );
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }

  /** Keep decisions leave the ledger intact, even when the original posting is locked. */
  private async executeDecision(
    lockedGroup: BankUpdateReviewContext,
    decision: ResolveBankUpdateDto,
    trx: Knex.Transaction,
  ): Promise<number | null> {
    if (decision.action === 'keep') {
      await this.acknowledgePendingUpdates(lockedGroup.changes.changedIds, trx);
      return null;
    }
    return this.applyBankChanges(lockedGroup, decision.posting, trx);
  }

  /** Acknowledge only the pending revisions while preserving the original posting. */
  private async acknowledgePendingUpdates(
    changedFeedRowIds: number[],
    trx: Knex.Transaction,
  ): Promise<void> {
    await this.uncategorizedBankTransaction()
      .query(trx)
      .whereIn('id', changedFeedRowIds)
      .patch({ bankUpdateResolvedAt: new Date() });
  }

  /** Replace the group at its revised total or reverse a fully removed posting. */
  private async applyBankChanges(
    lockedGroup: BankUpdateReviewContext,
    proposedPosting: ResolveBankUpdateDto['posting'],
    trx: Knex.Transaction,
  ): Promise<number | null> {
    const { review, sources: linkedFeedRows } = lockedGroup;
    this.assertCanReversePosting(review);

    // A complete removal only reverses the original posting. Otherwise validate
    // the replacement before making any changes to the ledger.
    const remainingFeedRowIds = lockedGroup.changes.remainingIds;
    const replacementPosting = remainingFeedRowIds.length
      ? await this.validateReplacementPosting(review.accountId, proposedPosting)
      : null;

    await this.uncategorizeBankTransaction.reverseLockedGroup(
      lockedGroup.uncategorizedTransactionId,
      linkedFeedRows,
      'applyBankUpdate',
      trx,
    );
    if (!replacementPosting) return null;

    return this.categorizeBankTransaction.categorize(
      remainingFeedRowIds,
      replacementPosting,
      trx,
    );
  }

  /** Reject changes to reconciled, period-locked or incompatible postings. */
  private assertCanReversePosting(
    review: BankUpdateReviewContext['review'],
  ): void {
    if (review.reconciliationId != null) {
      throw reconciliationLockedError(review.reconciliationId);
    }
    if (review.isLocked) {
      throw new ServiceError(ERRORS.TRANSACTIONS_DATE_LOCKED);
    }
    if (!review.canRecategorize) {
      throw new ServiceError('BANK_UPDATE_INCOMPATIBLE');
    }
  }

  /** Check the replacement account, exchange rate, transaction type and posting date. */
  private async validateReplacementPosting(
    bankAccountId: number,
    proposedPosting: ResolveBankUpdateDto['posting'],
  ): Promise<CategorizeBankTransactionDto> {
    if (
      !proposedPosting ||
      proposedPosting.creditAccountId === bankAccountId ||
      !(proposedPosting.exchangeRate > 0)
    ) {
      throw new ServiceError('INVALID_BANK_UPDATE_POSTING');
    }

    this.bankTransactionValidator.validateCashflowTransactionType(
      proposedPosting.transactionType,
    );
    await this.financialLocks.transactionLockingGuard(proposedPosting.date);
    return proposedPosting;
  }

  /** Publish the original review and any replacement ID for auditing in the same transaction. */
  private async publishResolution(
    review: BankUpdateReviewContext['review'],
    action: ResolveBankUpdateDto['action'],
    replacementPostingId: number | null,
    trx: Knex.Transaction,
  ): Promise<void> {
    await this.eventPublisher.emitAsync(events.cashflow.onBankUpdateResolved, {
      trx,
      postingId: review.postingId,
      replacementId: replacementPostingId,
      action,
      rows: review.rows,
    } satisfies BankUpdateResolved);
  }
}
