import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { EventTrackerService } from '../EventTracker.service';
import {
  SALE_RECEIPT_PDF_VIEWED,
  SALE_RECEIPT_MAIL_SENT,
  CREDIT_NOTE_PDF_VIEWED,
  CREDIT_NOTE_MAIL_SENT,
} from '../event-tracker';

@Injectable()
export class DocumentEventsTracker {
  constructor(private readonly posthog: EventTrackerService) {}

  /** Records the sale receipt PDF viewed event without document contents. */
  @OnEvent(events.saleReceipt.onPdfViewed)
  trackSaleReceiptPdfViewed() {
    this.posthog.trackEvent({ event: SALE_RECEIPT_PDF_VIEWED, properties: {} });
  }

  /** Records the sale receipt mail sent event without document contents. */
  @OnEvent(events.saleReceipt.onMailSent)
  trackSaleReceiptMailSent() {
    this.posthog.trackEvent({ event: SALE_RECEIPT_MAIL_SENT, properties: {} });
  }

  /** Records the credit note PDF viewed event without document contents. */
  @OnEvent(events.creditNote.onPdfViewed)
  trackCreditNotePdfViewed() {
    this.posthog.trackEvent({ event: CREDIT_NOTE_PDF_VIEWED, properties: {} });
  }

  /** Records the credit note mail sent event without document contents. */
  @OnEvent(events.creditNote.onMailSent)
  trackCreditNoteMailSent() {
    this.posthog.trackEvent({ event: CREDIT_NOTE_MAIL_SENT, properties: {} });
  }
}
