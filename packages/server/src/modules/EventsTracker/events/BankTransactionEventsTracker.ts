import type { Knex } from 'knex';
import {
  BANK_TRANSACTION_CREATED,
  BANK_TRANSACTION_DELETED,
  BANK_TRANSACTION_RESTORED,
  BANK_FEED_CONNECTED,
  BANK_FEED_CONNECTION_FAILED,
  BANK_FEED_SYNC_COMPLETED,
  BANK_FEED_SYNC_FAILED,
  BANK_TRANSACTION_MATCHED,
  BANK_TRANSACTION_UNMATCHED,
  BANK_TRANSACTION_EXCLUDED,
  BANK_TRANSACTION_CATEGORIZED,
  BANK_TRANSACTION_UNCATEGORIZED,
  BANK_ACCOUNT_DISCONNECTED,
} from '../event-tracker';
import { Injectable } from '@nestjs/common';
import { EventTrackerService } from '../EventTracker.service';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import type {
  IBankTransactionMatchedEventPayload,
  IBankTransactionUnmatchedEventPayload,
} from '@/modules/BankingMatching/types';
import { IBankTransactionExcludedEventPayload } from '@/modules/BankingTransactionsExclude/types/BankTransactionsExclude.types';
import {
  ICashflowTransactionCategorizedPayload,
  ICashflowTransactionUncategorizedPayload,
} from '@/modules/BankingTransactions/types/BankingTransactions.types';
import { IBankAccountDisconnectedEventPayload } from '@/modules/BankingAccounts/types/BankAccounts.types';

@Injectable()
export class BankTransactionEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /**
   * Count a saved bank match only after the entire matching operation commits.
   */
  @OnEvent(events.bankMatch.onMatched)
  public handleTrackBankTransactionMatchedEvent({
    trx,
  }: IBankTransactionMatchedEventPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_MATCHED,
    });
  }

  /**
   * Distinguish a removed match from the original matching operation.
   */
  @OnEvent(events.bankMatch.onUnmatched)
  public handleTrackBankTransactionUnmatchedEvent({
    trx,
  }: IBankTransactionUnmatchedEventPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_UNMATCHED,
    });
  }

  /** Records the bank operation only after commit. */
  @OnEvent(events.bankTransactions.onExcluded)
  public handleTrackBankTransactionExcludedEvent({
    trx,
  }: IBankTransactionExcludedEventPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_EXCLUDED,
      properties: {},
    });
  }

  /** Records the bank operation only after commit. */
  @OnEvent(events.cashflow.onTransactionCategorized)
  public handleTrackBankTransactionCategorizedEvent({
    trx,
  }: ICashflowTransactionCategorizedPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_CATEGORIZED,
      properties: {},
    });
  }

  /** Records the bank operation only after commit. */
  @OnEvent(events.cashflow.onTransactionUncategorized)
  public handleTrackBankTransactionUncategorizedEvent({
    trx,
  }: ICashflowTransactionUncategorizedPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_UNCATEGORIZED,
      properties: {},
    });
  }

  /** Records the bank operation only after commit. */
  @OnEvent(events.bankAccount.onDisconnected)
  public handleTrackBankAccountDisconnectedEvent({
    trx,
  }: IBankAccountDisconnectedEventPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_ACCOUNT_DISCONNECTED,
      properties: {},
    });
  }

  /** Records the bank transaction created event. */
  @OnEvent(events.cashflow.onTransactionCreated)
  trackTransactionCreated({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_CREATED,
    });
  }

  /** Records the bank transaction deleted event. */
  @OnEvent(events.cashflow.onTransactionDeleted)
  trackTransactionDeleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_DELETED,
    });
  }

  /** Records the bank transaction restored event. */
  @OnEvent(events.bankTransactions.onUnexcluded)
  trackUnexcluded({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_TRANSACTION_RESTORED,
    });
  }

  /** Records the bank feed connected event. */
  @OnEvent(events.plaid.onItemCreated)
  trackItemCreated() {
    this.posthog.trackEvent({ event: BANK_FEED_CONNECTED });
  }

  /** Records the bank feed connection failed event. */
  @OnEvent(events.plaid.onConnectionFailed)
  trackConnectionFailed() {
    this.posthog.trackEvent({ event: BANK_FEED_CONNECTION_FAILED });
  }

  /** Records the bank feed sync completed event. */
  @OnEvent(events.plaid.onSyncCompleted)
  trackSyncCompleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_FEED_SYNC_COMPLETED,
    });
  }

  /** Records the bank feed sync failed event. */
  @OnEvent(events.plaid.onSyncFailed)
  trackSyncFailed() {
    this.posthog.trackEvent({ event: BANK_FEED_SYNC_FAILED });
  }
}
