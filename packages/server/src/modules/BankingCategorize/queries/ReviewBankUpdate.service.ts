import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { isEqual, keyBy, pick } from 'lodash';
import * as moment from 'moment';
import { Account } from '@/modules/Accounts/models/Account.model';
import type { BankReconciliationTransaction } from '@/modules/BankingReconciliation/models/BankReconciliationTransaction';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { ServiceError } from '@/modules/Items/ServiceError';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { FinancialTransactionLocking } from '@/modules/TransactionsLocking/guards/FinancialTransactionLockingGuard';
import { ERRORS } from '@/modules/TransactionsLocking/constants';
import { UncategorizeBankTransactionService } from '../commands/UncategorizeBankTransaction.service';
import type {
  BankUpdateReviewDto,
  BankUpdateRowDto,
  ResolveBankUpdateDto,
} from '../dtos/BankUpdate.dto';

/** Reject decisions made against a previous posting or bank revision. */
function staleReview(): ServiceError {
  return new ServiceError(
    'BANK_UPDATE_STALE',
    'Reload the bank update before continuing.',
    undefined,
    HttpStatus.CONFLICT,
  );
}

/** Preserve the original signed bank values independently of the user-entered posting. */
function reviewRow(row: UncategorizedBankTransaction): BankUpdateRowDto {
  return {
    id: row.id,
    description: row.description,
    amount: Number(row.amount),
    date: moment(row.date).format('YYYY-MM-DD'),
    currencyCode: row.currencyCode,
    update: row.pendingBankUpdate
      ? { ...row.pendingBankUpdate, resolved: !!row.bankUpdateResolvedAt }
      : null,
  };
}

/** Collect the revisions and surviving rows together, rejecting zero totals and incompatible currencies. */
function planChanges(rows: BankUpdateRowDto[], currencyCode: string) {
  const versions: string[] = [];
  const changedIds: number[] = [];
  const remainingIds: number[] = [];
  let total = 0;
  let compatible = true;
  for (const row of rows) {
    const change = row.update && !row.update.resolved ? row.update : null;
    if (change) {
      versions.push(change.version);
      changedIds.push(row.id);
      if (change.removed) continue;
    }
    const values = change ?? row;
    if (
      (change && row.currencyCode && !change.currencyCode) ||
      (values.currencyCode && values.currencyCode !== currencyCode)
    ) {
      compatible = false;
    }
    // The bank feed stores amounts to three decimal places.
    total += Math.round(values.amount * 1000);
    remainingIds.push(row.id);
  }
  return {
    versions,
    changedIds,
    remainingIds,
    canPost: compatible && (!remainingIds.length || total !== 0),
  };
}

export interface BankUpdateReviewContext {
  uncategorizedTransactionId: number;
  postedTransaction: BankTransaction;
  sources: UncategorizedBankTransaction[];
  changes: ReturnType<typeof planChanges>;
  review: Omit<
    BankUpdateReviewDto,
    'accountName' | 'reconciliationAccountName' | 'posting'
  >;
}

@Injectable()
export class ReviewBankUpdateService {
  /** Reads the posting, its source rows and the financial period policy. */
  constructor(
    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransaction: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
    @Inject(BankTransaction.name)
    private readonly bankTransaction: TenantModelProxy<typeof BankTransaction>,
    @Inject(Account.name)
    private readonly account: TenantModelProxy<typeof Account>,
    private readonly locks: FinancialTransactionLocking,
    private readonly uncategorize: UncategorizeBankTransactionService,
  ) {}

  /** Return the review without exposing tenant models or internal resolution state. */
  public async review(
    uncategorizedTransactionId: number,
  ): Promise<BankUpdateReviewDto> {
    const { review, postedTransaction } = await this.loadReview(
      uncategorizedTransactionId,
    );
    const { accountId, reconciliationAccountId, ...details } = review;
    const accounts = await this.getReviewAccounts(
      postedTransaction,
      reconciliationAccountId,
    );

    return {
      accountId,
      accountName: accounts[accountId]?.name ?? null,
      reconciliationAccountId,
      reconciliationAccountName:
        reconciliationAccountId == null
          ? null
          : (accounts[reconciliationAccountId]?.name ?? null),
      ...details,
      posting: this.getPostingDetails(
        postedTransaction,
        accounts[postedTransaction.creditAccountId]?.name ?? null,
      ),
    };
  }

  /** Lock the group and verify that the reviewer saw every outstanding revision. */
  public async lockForResolution(
    uncategorizedTransactionId: number,
    decision: Pick<ResolveBankUpdateDto, 'postingId' | 'versions'>,
    trx: Knex.Transaction,
  ): Promise<BankUpdateReviewContext> {
    const context = await this.loadReview(uncategorizedTransactionId, trx);
    const { review, changes } = context;
    if (
      !changes.versions.length ||
      decision.postingId !== review.postingId ||
      !isEqual(changes.versions, decision.versions)
    ) {
      throw staleReview();
    }
    return context;
  }

  /** Load the complete posting and, during resolution, lock its sources in the same order as undo. */
  private async loadReview(
    uncategorizedTransactionId: number,
    trx?: Knex.Transaction,
  ): Promise<BankUpdateReviewContext> {
    const { postedTransaction, linkedFeedRows } = await this.loadPostingGroup(
      uncategorizedTransactionId,
      trx,
    );
    const reconciliationLink = await this.findReconciliationLink(
      postedTransaction,
      trx,
    );
    const reviewRows = this.buildReviewRows(linkedFeedRows);

    // Only pending revisions affect the proposed posting. Period locks, reconciliation,
    // currency mismatches and zero totals can block replacement while still allowing Keep.
    const isPeriodLocked = await this.isPeriodLocked(postedTransaction.date);
    const proposedChanges = planChanges(
      reviewRows,
      postedTransaction.currencyCode,
    );
    const canRecategorize =
      !isPeriodLocked && !reconciliationLink && proposedChanges.canPost;

    return {
      uncategorizedTransactionId,
      postedTransaction,
      sources: linkedFeedRows,
      changes: proposedChanges,
      review: {
        accountId: postedTransaction.cashflowAccountId,
        postingId: postedTransaction.id,
        isLocked: isPeriodLocked,
        reconciliationId: reconciliationLink?.reconciliationId ?? null,
        reconciliationAccountId: reconciliationLink?.accountId ?? null,
        canRecategorize,
        rows: reviewRows,
      },
    };
  }

  /** Find the selected feed row and verify that it still references a cashflow posting. */
  private async getCategorizedFeedRow(
    uncategorizedTransactionId: number,
    trx?: Knex.Transaction,
  ): Promise<UncategorizedBankTransaction> {
    // The register passes a feed row ID. Any row in a group can identify the posting.
    const selectedFeedRow = await this.uncategorizedBankTransaction()
      .query(trx)
      .findById(uncategorizedTransactionId);

    if (
      !selectedFeedRow?.categorized ||
      !selectedFeedRow.categorizeRefId ||
      selectedFeedRow.categorizeRefType !== 'CashflowTransaction'
    ) {
      throw staleReview();
    }
    return selectedFeedRow;
  }

  /** Load the posting and verify that all linked feed rows still belong to its bank account. */
  private async loadPostingGroup(
    uncategorizedTransactionId: number,
    trx?: Knex.Transaction,
  ) {
    const selectedFeedRow = await this.getCategorizedFeedRow(
      uncategorizedTransactionId,
      trx,
    );
    // Opening the drawer takes no row locks. During resolution, lock all sources
    // in ID order before locking the posting, even if the user selected a later row.
    const linkedFeedRows = await this.uncategorize.postingRows(
      selectedFeedRow,
      trx,
    );
    const bankTransactionQuery = this.bankTransaction()
      .query(trx)
      .findById(selectedFeedRow.categorizeRefId);
    if (trx) bankTransactionQuery.forUpdate();
    const postedTransaction = await bankTransactionQuery;

    // Another user may have undone or replaced the posting since the first lookup.
    if (!postedTransaction) throw staleReview();
    const includesSelectedRow = linkedFeedRows.some(
      /** Require the requested row to still belong to this posting. */
      (feedRow) => feedRow.id === uncategorizedTransactionId,
    );
    if (!includesSelectedRow) throw staleReview();

    for (const feedRow of linkedFeedRows) {
      if (
        !feedRow.categorized ||
        feedRow.accountId !== postedTransaction.cashflowAccountId
      ) {
        throw staleReview();
      }
    }
    return { postedTransaction, linkedFeedRows };
  }

  /** Find the first reconciliation that prevents replacing the posting. */
  private async findReconciliationLink(
    postedTransaction: BankTransaction,
    trx?: Knex.Transaction,
  ) {
    // One reconciled ledger line protects the whole posting. The drawer uses
    // both IDs to open the statement, which may be on the other side of a transfer.
    return postedTransaction
      .$relatedQuery<BankReconciliationTransaction>(
        'reconciliationTransactions',
        trx,
      )
      .select('reconciliationId', 'accountId')
      .orderBy('id')
      .first();
  }

  /** Build the comparison for the whole group and reject reviews with no remaining bank updates. */
  private buildReviewRows(
    linkedFeedRows: UncategorizedBankTransaction[],
  ): BankUpdateRowDto[] {
    // Keep acknowledged differences visible when the user reopens the review.
    const reviewRows = linkedFeedRows.map(reviewRow);
    const hasBankUpdate = reviewRows.some(
      /** A reversion or a completed replacement can remove the last change. */
      ({ update }) => update != null,
    );
    if (!hasBankUpdate) throw staleReview();
    return reviewRows;
  }

  /** Fetch account names in one query only when displaying the review. */
  private async getReviewAccounts(
    postedTransaction: BankTransaction,
    reconciliationAccountId: number | null,
  ) {
    const accountIds = new Set([
      postedTransaction.cashflowAccountId,
      postedTransaction.creditAccountId,
    ]);
    if (reconciliationAccountId != null)
      accountIds.add(reconciliationAccountId);

    const accounts = await this.account()
      .query()
      .select('id', 'name')
      .findByIds([...accountIds]);
    return keyBy(accounts, 'id');
  }

  /** Select the original posting fields used to prefill the recategorization form. */
  private getPostingDetails(
    postedTransaction: BankTransaction,
    creditAccountName: string | null,
  ): BankUpdateReviewDto['posting'] {
    return {
      creditAccountId: postedTransaction.creditAccountId,
      creditAccountName,
      ...pick(postedTransaction, [
        'transactionType',
        'transactionNumber',
        'referenceNo',
        'exchangeRate',
        'description',
        'branchId',
        'currencyCode',
        'date',
      ]),
    };
  }

  /** Read the same financial period policy that guards deletion of the posted cashflow. */
  private async isPeriodLocked(date: Date): Promise<boolean> {
    try {
      await this.locks.transactionLockingGuard(date);
      return false;
    } catch (error) {
      if (
        error instanceof ServiceError &&
        error.errorType === ERRORS.TRANSACTIONS_DATE_LOCKED
      )
        return true;
      throw error;
    }
  }
}
