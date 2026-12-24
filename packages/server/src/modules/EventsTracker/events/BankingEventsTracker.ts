import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import type { IAccountEventCreatedPayload } from '@/modules/Accounts/Accounts.types';
import { EventTrackerService } from '../EventTracker.service';

interface ReconciliationEvent {
  trx: Knex.Transaction;
}

@Injectable()
export class BankingEventsTracker {
  /** Use the same post-commit attribution for bank feeds and reconciliation. */
  constructor(private readonly tracker: EventTrackerService) {}

  /** Count each newly persisted feed account once, even when one institution supplies several. */
  @OnEvent(events.accounts.onCreated)
  onAccountCreated({ account, trx }: IAccountEventCreatedPayload) {
    if (!account?.plaidItemId || !account.plaidAccountId) return;
    this.tracker.trackEventAfterCommit(trx, {
      event: 'Bank account connected',
      properties: { provider: 'plaid' },
    });
  }

  /** Count a newly saved reconciliation draft independently of later draft edits. */
  @OnEvent(events.bankReconciliation.onCreated)
  onStarted({ trx }: ReconciliationEvent) {
    this.tracker.trackEventAfterCommit(trx, {
      event: 'Reconciliation started',
    });
  }

  /** Count completion only after the balanced statement and cleared links commit. */
  @OnEvent(events.bankReconciliation.onFinished)
  onFinished({ trx }: ReconciliationEvent) {
    this.tracker.trackEventAfterCommit(trx, {
      event: 'Reconciliation completed',
    });
  }

  /** Count a single undo even when it invalidates several later reconciliations. */
  @OnEvent(events.bankReconciliation.onUndone)
  onUndone({
    trx,
    voidedReconciliationIds,
  }: ReconciliationEvent & { voidedReconciliationIds: number[] }) {
    this.tracker.trackEventAfterCommit(trx, {
      event: 'Reconciliation undone',
      properties: { voidedCount: voidedReconciliationIds.length },
    });
  }
}
