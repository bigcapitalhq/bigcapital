import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { EventTrackerService } from '../EventTracker.service';
import {
  RECURRING_INVOICE_CREATED,
  RECURRING_INVOICE_EDITED,
  RECURRING_INVOICE_DELETED,
  RECURRING_INVOICE_PAUSED,
  RECURRING_INVOICE_RESUMED,
  RECURRING_INVOICE_GENERATED,
  RECURRING_INVOICE_GENERATION_FAILED,
  RECURRING_INVOICE_COMPLETED,
} from '../event-tracker';

@Injectable()
export class RecurringInvoiceEventsTracker {
  constructor(private readonly posthog: EventTrackerService) {}

  /** Records the recurring invoice created event. */
  @OnEvent(events.recurringInvoice.onCreated)
  trackCreated() {
    this.posthog.trackEvent({ event: RECURRING_INVOICE_CREATED });
  }

  /** Records the recurring invoice edited event. */
  @OnEvent(events.recurringInvoice.onEdited)
  trackEdited() {
    this.posthog.trackEvent({ event: RECURRING_INVOICE_EDITED });
  }

  /** Records the recurring invoice deleted event. */
  @OnEvent(events.recurringInvoice.onDeleted)
  trackDeleted() {
    this.posthog.trackEvent({ event: RECURRING_INVOICE_DELETED });
  }

  /** Records the recurring invoice paused event. */
  @OnEvent(events.recurringInvoice.onPaused)
  trackPaused({ automatic = false }: { automatic?: boolean } = {}) {
    this.posthog.trackEvent({
      event: RECURRING_INVOICE_PAUSED,
      properties: { automatic },
    });
  }

  /** Records the recurring invoice resumed event. */
  @OnEvent(events.recurringInvoice.onResumed)
  trackResumed({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: RECURRING_INVOICE_RESUMED,
    });
  }

  /** Records the recurring invoice generated event. */
  @OnEvent(events.recurringInvoice.onGenerated)
  trackGenerated({ mode }: { mode?: 'scheduled' | 'manual' } = {}) {
    this.posthog.trackEvent({
      event: RECURRING_INVOICE_GENERATED,
      properties: { mode },
    });
  }

  /** Records the recurring invoice generation failed event. */
  @OnEvent(events.recurringInvoice.onGenerationFailed)
  trackGenerationFailed({ mode }: { mode?: 'scheduled' | 'manual' } = {}) {
    this.posthog.trackEvent({
      event: RECURRING_INVOICE_GENERATION_FAILED,
      properties: { mode },
    });
  }

  /** Records the recurring invoice completed event. */
  @OnEvent(events.recurringInvoice.onCompleted)
  trackCompleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: RECURRING_INVOICE_COMPLETED,
    });
  }
}
