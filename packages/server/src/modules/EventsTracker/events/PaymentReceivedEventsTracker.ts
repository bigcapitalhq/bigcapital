import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { round } from 'lodash';
import { entriesAmountDiff } from '@/utils/entries-amount-diff';
import type {
  IPaymentReceivedCreatedPayload,
  IPaymentReceivedEditedPayload,
  IPaymentReceivedDeletedPayload,
} from '../../PaymentReceived/types/PaymentReceived.types';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import {
  PAYMENT_RECEIVED_CREATED,
  PAYMENT_RECEIVED_EDITED,
  PAYMENT_RECEIVED_DELETED,
  PAYMENT_RECEIVED_PDF_VIEWED,
  PAYMENT_RECEIVED_MAIL_SENT,
} from '../event-tracker';

@Injectable()
export class PaymentReceivedEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Count the payment and its invoice transitions only after the transaction succeeds. */
  @OnEvent(events.paymentReceive.onCreated)
  public handleTrackPaymentReceivedCreatedEvent(
    payload: IPaymentReceivedCreatedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_RECEIVED_CREATED,
      properties: {},
    });
    this.trackInvoicePayments(payload);
  }

  /** A payment edit can increase the amount collected on one or more invoices. */
  @OnEvent(events.paymentReceive.onEdited)
  public handleTrackEditedPaymentReceivedEvent(
    payload: IPaymentReceivedEditedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: PAYMENT_RECEIVED_EDITED,
      properties: {},
    });
    this.trackInvoicePayments(payload);
  }

  /** Use the locked balances and the same per-invoice deltas as the accounting write. */
  private trackInvoicePayments(
    payload: IPaymentReceivedCreatedPayload | IPaymentReceivedEditedPayload,
  ) {
    const { invoicesBeforePayment, paymentReceive, trx } = payload;
    if (!invoicesBeforePayment?.length) return;

    const previous =
      'oldPaymentReceive' in payload ? payload.oldPaymentReceive.entries : [];
    const deltas = entriesAmountDiff(
      paymentReceive.entries,
      previous,
      'paymentAmount',
      'invoiceId',
    );
    const changes = new Map<number, number>();
    for (const delta of deltas) {
      changes.set(Number(delta.invoiceId), Number(delta.paymentAmount));
    }
    for (const invoice of invoicesBeforePayment) {
      const increase = changes.get(invoice.id);
      if (!(increase > 0 && invoice.dueAmount > 0)) continue;

      // Compare at the precision of the invoice payment column.
      const settled = round(invoice.dueAmount - increase, 3) <= 0;
      if (!settled && invoice.paymentAmount > 0) continue;
      this.posthog.trackEventAfterCommit(trx, {
        event: settled ? 'Invoice fully paid' : 'Invoice partially paid',
      });
    }
  }

  @OnEvent(events.paymentReceive.onDeleted)
  public handleTrackDeletedPaymentReceivedEvent({}: IPaymentReceivedDeletedPayload) {
    this.posthog.trackEvent({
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
}
