import type {
  ISaleReceiptCreatedPayload,
  ISaleReceiptEditedPayload,
} from '../../SaleReceipts/types/SaleReceipts.types';
import type {
  ICreditNoteCreatedPayload,
  ICreditNoteEditedPayload,
} from '../../CreditNotes/types/CreditNotes.types';
import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { EventTrackerService } from '../EventTracker.service';
import {
  CREDIT_NOTE_CREATED,
  CREDIT_NOTE_EDITED,
  CREDIT_NOTE_DELETED,
  CREDIT_NOTE_OPENED,
  CREDIT_NOTE_APPLIED_TO_INVOICE,
  CREDIT_NOTE_APPLICATION_REMOVED,
  CREDIT_NOTE_REFUNDED,
  CREDIT_NOTE_REFUND_DELETED,
  SALE_RECEIPT_CREATED,
  SALE_RECEIPT_EDITED,
  SALE_RECEIPT_DELETED,
  SALE_RECEIPT_CLOSED,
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

  /** Records the credit note created event. */
  @OnEvent(events.creditNote.onCreated)
  trackCreditNoteCreated({ trx, creditNote }: ICreditNoteCreatedPayload) {
    this.posthog.trackEventAfterCommit(trx, { event: CREDIT_NOTE_CREATED });
    if (creditNote?.openedAt) this.trackOpened({ trx });
  }

  /** Records the credit note edited event. */
  @OnEvent(events.creditNote.onEdited)
  trackCreditNoteEdited({
    trx,
    creditNote,
    oldCreditNote,
  }: ICreditNoteEditedPayload) {
    this.posthog.trackEventAfterCommit(trx, { event: CREDIT_NOTE_EDITED });
    if (creditNote?.openedAt && !oldCreditNote?.openedAt)
      this.trackOpened({ trx });
  }

  /** Records the credit note deleted event. */
  @OnEvent(events.creditNote.onDeleted)
  trackCreditNoteDeleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, { event: CREDIT_NOTE_DELETED });
  }

  /** Records the credit note opened event. */
  @OnEvent(events.creditNote.onOpened)
  trackOpened({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, { event: CREDIT_NOTE_OPENED });
  }

  /** Records the credit note applied to invoice event. */
  @OnEvent(events.creditNote.onApplyToInvoicesCreated)
  trackApplyToInvoicesCreated({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: CREDIT_NOTE_APPLIED_TO_INVOICE,
    });
  }

  /** Records the credit note application removed event. */
  @OnEvent(events.creditNote.onApplyToInvoicesDeleted)
  trackApplyToInvoicesDeleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: CREDIT_NOTE_APPLICATION_REMOVED,
    });
  }

  /** Records the credit note refunded event. */
  @OnEvent(events.creditNote.onRefundCreated)
  trackRefundCreated({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, { event: CREDIT_NOTE_REFUNDED });
  }

  /** Records the credit note refund deleted event. */
  @OnEvent(events.creditNote.onRefundDeleted)
  trackRefundDeleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, {
      event: CREDIT_NOTE_REFUND_DELETED,
    });
  }

  /** Records the sale receipt created event. */
  @OnEvent(events.saleReceipt.onCreated)
  trackSaleReceiptCreated({ trx, saleReceipt }: ISaleReceiptCreatedPayload) {
    this.posthog.trackEventAfterCommit(trx, { event: SALE_RECEIPT_CREATED });
    if (saleReceipt?.closedAt) this.trackClosed({ trx });
  }

  /** Records the sale receipt edited event. */
  @OnEvent(events.saleReceipt.onEdited)
  trackSaleReceiptEdited({
    trx,
    saleReceipt,
    oldSaleReceipt,
  }: ISaleReceiptEditedPayload) {
    this.posthog.trackEventAfterCommit(trx, { event: SALE_RECEIPT_EDITED });
    if (saleReceipt?.closedAt && !oldSaleReceipt?.closedAt)
      this.trackClosed({ trx });
  }

  /** Records the sale receipt deleted event. */
  @OnEvent(events.saleReceipt.onDeleted)
  trackSaleReceiptDeleted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, { event: SALE_RECEIPT_DELETED });
  }

  /** Records the sale receipt closed event. */
  @OnEvent(events.saleReceipt.onClosed)
  trackClosed({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, { event: SALE_RECEIPT_CLOSED });
  }
}
