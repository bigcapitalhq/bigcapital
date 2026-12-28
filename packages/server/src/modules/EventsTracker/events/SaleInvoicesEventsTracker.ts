import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ISaleInvoiceCreatedPayload,
  ISaleInvoiceEditedPayload,
  ISaleInvoiceDeletedPayload,
} from '../../SaleInvoices/SaleInvoice.types';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import {
  SALE_INVOICE_CREATED,
  SALE_ESTIMATE_CONVERTED_TO_INVOICE,
  SALE_INVOICE_DELIVERED,
  SALE_INVOICE_WRITTEN_OFF,
  SALE_INVOICE_WRITE_OFF_CANCELLED,
  SALE_INVOICE_MAIL_REMINDER_SENT,
  SALE_INVOICE_DELETED,
  SALE_INVOICE_EDITED,
  SALE_INVOICE_MAIL_SENT,
  SALE_INVOICE_PDF_VIEWED,
  SALE_INVOICE_VIEWED,
} from '../event-tracker';

@Injectable()
export class SaleInvoiceEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Records the sale invoice created event after commit. */
  @OnEvent(events.saleInvoice.onCreated)
  public handleTrackInvoiceCreatedEvent(payload: ISaleInvoiceCreatedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: SALE_INVOICE_CREATED,
      properties: {},
    });
    // The invoice form creates an invoice directly from the source estimate.
    if (payload.saleInvoiceDTO?.fromEstimateId)
      this.posthog.trackEventAfterCommit(payload.trx, {
        event: SALE_ESTIMATE_CONVERTED_TO_INVOICE,
        properties: {},
      });
    if (payload.saleInvoice?.isDelivered) this.trackDelivered(payload);
  }

  /** Records the sale invoice edited event after commit. */
  @OnEvent(events.saleInvoice.onEdited)
  public handleTrackEditedInvoiceEvent(payload: ISaleInvoiceEditedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: SALE_INVOICE_EDITED,
      properties: {},
    });
    if (
      payload.saleInvoice?.isDelivered &&
      !payload.oldSaleInvoice?.isDelivered
    )
      this.trackDelivered(payload);
  }

  /** Records the sale invoice deleted event after commit. */
  @OnEvent(events.saleInvoice.onDeleted)
  public handleTrackDeletedInvoiceEvent(payload: ISaleInvoiceDeletedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: SALE_INVOICE_DELETED,
      properties: {},
    });
  }

  @OnEvent(events.saleInvoice.onViewed)
  public handleTrackViewedInvoiceEvent({}) {
    this.posthog.trackEvent({
      event: SALE_INVOICE_VIEWED,
      properties: {},
    });
  }

  @OnEvent(events.saleInvoice.onPdfViewed)
  public handleTrackPdfViewedInvoiceEvent({}) {
    this.posthog.trackEvent({
      event: SALE_INVOICE_PDF_VIEWED,
      properties: {},
    });
  }

  @OnEvent(events.saleInvoice.onMailSent)
  public handleTrackMailSentInvoiceEvent({}) {
    this.posthog.trackEvent({
      event: SALE_INVOICE_MAIL_SENT,
      properties: {},
    });
  }

  /** Records the sale invoice delivered event. */
  @OnEvent(events.saleInvoice.onDelivered)
  trackDelivered({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: SALE_INVOICE_DELIVERED,
      properties: {},
    });
  }

  /** Records the sale invoice written off event. */
  @OnEvent(events.saleInvoice.onWrittenoff)
  trackWrittenoff({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: SALE_INVOICE_WRITTEN_OFF,
      properties: {},
    });
  }

  /** Records the sale invoice write-off cancelled event. */
  @OnEvent(events.saleInvoice.onWrittenoffCanceled)
  trackWrittenoffCanceled({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: SALE_INVOICE_WRITE_OFF_CANCELLED,
      properties: {},
    });
  }

  /** Records the sale invoice reminder mail sent event. */
  @OnEvent(events.saleInvoice.onMailReminderSent)
  trackMailReminderSent() {
    this.posthog.trackEvent({
      event: SALE_INVOICE_MAIL_REMINDER_SENT,
      properties: {},
    });
  }
}
