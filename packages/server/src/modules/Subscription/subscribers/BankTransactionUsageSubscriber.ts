import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import type {
  ICashflowTransactionCategorizedPayload,
  ICashflowTransactionUncategorizedPayload,
} from '@/modules/BankingCategorize/types/BankingCategorize.types';
import type {
  IBankTransactionMatchedEventPayload,
  IBankTransactionUnmatchedEventPayload,
} from '@/modules/BankingMatching/types';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import type {
  ICommandCashflowCreatedPayload,
  ICommandCashflowDeletedPayload,
} from '@/modules/BankingTransactions/types/BankingTransactions.types';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { isCloudDeployment } from '@/utils/deployment';
import { FreeTransactionUsageService } from '../access/FreeTransactionUsage.service';

/**
 * Identifies each source feed row once when posting or undoing a grouped cashflow.
 */
function feedIds(rows: { id: number }[]): number[] {
  const ids = new Set<number>();
  for (const row of rows) ids.add(row.id);
  return [...ids];
}

@Injectable()
export class BankTransactionUsageSubscriber {
  /**
   * Registers posted bank activity with the organization's transaction counter.
   */
  constructor(
    private readonly usage: FreeTransactionUsageService,
    @Inject(UncategorizedBankTransaction.name)
    private readonly feedModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /**
   * Releases each row only when it no longer has a categorization or any matches.
   */
  private async releaseUnpostedFeeds(
    trx: Knex.Transaction | undefined,
    ids: number[],
  ): Promise<void> {
    if (!isCloudDeployment() || !ids.length) return;
    if (!trx)
      throw new Error('Reversing bank usage requires a tenant transaction.');

    const feed = this.feedModel();
    const restored = await feed
      .query(trx)
      .whereIn('id', ids)
      .modify('notCategorized')
      .whereNotExists(feed.relatedQuery('matchedBankTransactions', trx))
      .forUpdate()
      .select('id');
    for (const row of restored) {
      await this.usage.trackDelete(trx, 'BankFeed', row.id);
    }
  }

  /**
   * Marks generated cashflows and payments before the bank operation creates them.
   */
  @OnEvent(events.cashflow.onTransactionCategorizing, { suppressErrors: false })
  @OnEvent(events.bankMatch.onMatching, { suppressErrors: false })
  public onBankOperationStarted({ trx }: { trx?: Knex.Transaction }): void {
    this.usage.beginBatch(trx);
  }

  /**
   * Tracks manual cashflows while keeping generated cashflows covered by their feed rows.
   */
  @OnEvent(events.cashflow.onTransactionCreated, { suppressErrors: false })
  public onCashflowCreated({
    trx,
    cashflowTransaction,
  }: ICommandCashflowCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'CashflowTransaction', cashflowTransaction.id);
  }

  /**
   * Releases the recorded units for a deleted cashflow, including zero for generated postings.
   */
  @OnEvent(events.cashflow.onTransactionDeleted, { suppressErrors: false })
  public onCashflowDeleted({
    trx,
    cashflowTransactionId,
  }: ICommandCashflowDeletedPayload): Promise<void> {
    return this.usage.trackDelete(
      trx,
      'CashflowTransaction',
      cashflowTransactionId,
    );
  }

  /**
   * Counts each categorized feed row once, even when several rows create one cashflow.
   */
  @OnEvent(events.cashflow.onTransactionCategorized, { suppressErrors: false })
  public onCategorized({
    trx,
    uncategorizedTransactions,
  }: ICashflowTransactionCategorizedPayload): Promise<void> {
    return this.usage.trackBankFeeds(trx, feedIds(uncategorizedTransactions));
  }

  /**
   * Releases every feed row restored by undoing the categorization.
   */
  @OnEvent(events.cashflow.onTransactionUncategorized, {
    suppressErrors: false,
  })
  public onUncategorized({
    trx,
    uncategorizedTransactions,
  }: ICashflowTransactionUncategorizedPayload): Promise<void> {
    return this.releaseUnpostedFeeds(trx, feedIds(uncategorizedTransactions));
  }

  /**
   * Counts matched feed rows independently of the number of linked documents or generated payments.
   */
  @OnEvent(events.bankMatch.onMatched, { suppressErrors: false })
  public onMatched({
    trx,
    uncategorizedTransactionIds,
  }: IBankTransactionMatchedEventPayload): Promise<void> {
    return this.usage.trackBankFeeds(trx, [
      ...new Set(uncategorizedTransactionIds),
    ]);
  }

  /**
   * Releases the unmatched feed row independently of the linked documents.
   */
  @OnEvent(events.bankMatch.onUnmatched, { suppressErrors: false })
  public onUnmatched({
    trx,
    uncategorizedTransactionId,
  }: IBankTransactionUnmatchedEventPayload): Promise<void> {
    return this.releaseUnpostedFeeds(trx, [uncategorizedTransactionId]);
  }
}
