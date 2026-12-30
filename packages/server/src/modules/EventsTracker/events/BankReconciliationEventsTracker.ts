import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { EventTrackerService } from '../EventTracker.service';
import {
  BANK_RECONCILIATION_STARTED,
  BANK_RECONCILIATION_SAVED,
  BANK_RECONCILIATION_COMPLETED,
  BANK_RECONCILIATION_UNDONE,
  BANK_RECONCILIATION_DELETED,
} from '../event-tracker';

@Injectable()
export class BankReconciliationEventsTracker {
  constructor(private readonly posthog: EventTrackerService) {}

  /** Records the bank reconciliation started event. */
  @OnEvent(events.bankReconciliation.onCreated)
  trackCreated({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RECONCILIATION_STARTED,
    });
  }

  /** Records the bank reconciliation saved event. */
  @OnEvent(events.bankReconciliation.onUpdated)
  trackUpdated({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RECONCILIATION_SAVED,
    });
  }

  /** Records the bank reconciliation completed event. */
  @OnEvent(events.bankReconciliation.onFinished)
  trackFinished({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RECONCILIATION_COMPLETED,
    });
  }

  /** Records the bank reconciliation undone event. */
  @OnEvent(events.bankReconciliation.onUndone)
  trackUndone({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RECONCILIATION_UNDONE,
    });
  }

  /** Records the bank reconciliation deleted event. */
  @OnEvent(events.bankReconciliation.onDeleted)
  trackDeleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RECONCILIATION_DELETED,
    });
  }
}
