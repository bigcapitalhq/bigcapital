import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  IExpenseCreatedPayload,
  IExpenseEventEditPayload,
  IExpenseEventDeletePayload,
} from '../../Expenses/Expenses.types';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import {
  EXPENSE_CREATED,
  EXPENSE_PUBLISHED,
  EXPENSE_VIEWED,
  EXPENSE_EDITED,
  EXPENSE_DELETED,
} from '../event-tracker';

@Injectable()
export class ExpenseEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Records the expense created event after commit. */
  @OnEvent(events.expenses.onCreated)
  public handleTrackExpenseCreatedEvent(payload: IExpenseCreatedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: EXPENSE_CREATED,
      properties: {},
    });
    if (payload.expense?.isPublished) this.trackPublished(payload);
  }

  /** Records the expense edited event after commit. */
  @OnEvent(events.expenses.onEdited)
  public handleTrackEditedExpenseEvent(payload: IExpenseEventEditPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: EXPENSE_EDITED,
      properties: {},
    });
    if (payload.expense?.isPublished && !payload.oldExpense?.isPublished)
      this.trackPublished(payload);
  }

  /** Records the expense deleted event after commit. */
  @OnEvent(events.expenses.onDeleted)
  public handleTrackDeletedExpenseEvent(payload: IExpenseEventDeletePayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: EXPENSE_DELETED,
      properties: {},
    });
  }

  /** Records the expense published event. */
  @OnEvent(events.expenses.onPublished)
  trackPublished({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: EXPENSE_PUBLISHED,
      properties: {},
    });
  }

  /** Records the expense viewed event. */
  @OnEvent(events.expenses.onViewed)
  trackViewed() {
    this.posthog.trackEvent({ event: EXPENSE_VIEWED, properties: {} });
  }
}
