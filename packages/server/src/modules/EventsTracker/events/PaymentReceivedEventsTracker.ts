import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  IPaymentReceivedCreatedPayload,
  IPaymentReceivedEditedPayload,
  IPaymentReceivedDeletedPayload,
} from '../../PaymentReceived/types/PaymentReceived.types';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import {
  SALE_INVOICE_FULLY_PAID,
  PAYMENT_RECEIVED_CREATED,
  PAYMENT_RECEIVED_VIEWED,
  PAYMENT_RECEIVED_EDITED,
  PAYMENT_RECEIVED_DELETED,
  PAYMENT_RECEIVED_PDF_VIEWED,
  PAYMENT_RECEIVED_MAIL_SENT,
} from '../event-tracker';

@Injectable()
export class PaymentReceivedEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Records the payment received created event after commit. */
  @OnEvent(events.paymentReceive.onCreated)
  public handleTrackPaymentReceivedCreatedEvent(
    payload: IPaymentReceivedCreatedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_RECEIVED_CREATED,
      properties: {},
    });
  }

  /** Records the payment received edited event after commit. */
  @OnEvent(events.paymentReceive.onEdited)
  public handleTrackEditedPaymentReceivedEvent(
    payload: IPaymentReceivedEditedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_RECEIVED_EDITED,
      properties: {},
    });
  }

  /** Counts each document settled by a new or increased payment once. */
  @OnEvent(events.paymentReceive.onCreated)
  @OnEvent(events.paymentReceive.onEdited)
  trackSettlements(
    payload: IPaymentReceivedCreatedPayload | IPaymentReceivedEditedPayload,
  ) {
    for (let i = 0; i < (payload.settledCount ?? 0); i++) {
      this.posthog.trackEventAfterCommit(payload.trx, {
        event: SALE_INVOICE_FULLY_PAID,
        properties: {},
      });
    }
  }

  /** Records the payment received deleted event after commit. */
  @OnEvent(events.paymentReceive.onDeleted)
  public handleTrackDeletedPaymentReceivedEvent(
    payload: IPaymentReceivedDeletedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_RECEIVED_DELETED,
      properties: {},
    });
  }

  @OnEvent(events.paymentReceive.onPdfViewed)
  public handleTrackPdfViewedPaymentReceivedEvent({}: IPaymentReceivedDeletedPayload) {
    this.posthog.trackEvent({
      event: PAYMENT_RECEIVED_PDF_VIEWED,
      properties: {},
    });
  }

  @OnEvent(events.paymentReceive.onMailSent)
  public handleTrackMailSentPaymentReceivedEvent({}: IPaymentReceivedDeletedPayload) {
    this.posthog.trackEvent({
      event: PAYMENT_RECEIVED_MAIL_SENT,
      properties: {},
    });
  }

  /** Records the payment received viewed event. */
  @OnEvent(events.paymentReceive.onViewed)
  trackViewed() {
    this.posthog.trackEvent({ event: PAYMENT_RECEIVED_VIEWED, properties: {} });
  }
}
