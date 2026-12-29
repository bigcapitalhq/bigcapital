import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  IBillPaymentEventCreatedPayload,
  IBillPaymentEventEditedPayload,
  IBillPaymentEventDeletedPayload,
} from '../../BillPayments/types/BillPayments.types';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import {
  BILL_FULLY_PAID,
  PAYMENT_MADE_CREATED,
  PAYMENT_MADE_VIEWED,
  PAYMENT_MADE_EDITED,
  PAYMENT_MADE_DELETED,
} from '../event-tracker';

@Injectable()
export class PaymentMadeEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Records the payment made created event after commit. */
  @OnEvent(events.billPayment.onCreated)
  public handleTrackPaymentMadeCreatedEvent(
    payload: IBillPaymentEventCreatedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_MADE_CREATED,
      properties: {},
    });
  }

  /** Records the payment made edited event after commit. */
  @OnEvent(events.billPayment.onEdited)
  public handleTrackEditedPaymentMadeEvent(
    payload: IBillPaymentEventEditedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_MADE_EDITED,
      properties: {},
    });
  }

  /** Counts each document settled by a new or increased payment once. */
  @OnEvent(events.billPayment.onCreated)
  @OnEvent(events.billPayment.onEdited)
  trackSettlements(
    payload: IBillPaymentEventCreatedPayload | IBillPaymentEventEditedPayload,
  ) {
    for (let i = 0; i < (payload.settledCount ?? 0); i++) {
      this.posthog.trackEventAfterCommit(payload.trx, {
        event: BILL_FULLY_PAID,
        properties: {},
      });
    }
  }

  /** Records the payment made deleted event after commit. */
  @OnEvent(events.billPayment.onDeleted)
  public handleTrackDeletedPaymentMadeEvent(
    payload: IBillPaymentEventDeletedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_MADE_DELETED,
      properties: {},
    });
  }

  /** Records the payment made viewed event. */
  @OnEvent(events.billPayment.onViewed)
  trackViewed() {
    this.posthog.trackEvent({ event: PAYMENT_MADE_VIEWED, properties: {} });
  }
}
