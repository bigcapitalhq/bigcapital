import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import type { ISaleInvoiceCreatedPayload } from '../../SaleInvoices/SaleInvoice.types';
import type {
  ISaleEstimateApprovedEvent,
  ISaleEstimateCreatedPayload,
  ISaleEstimateEditedPayload,
  ISaleEstimateDeletedPayload,
} from '../../SaleEstimates/types/SaleEstimates.types';
import { EventTrackerService } from '../EventTracker.service';
import {
  SALE_ESTIMATE_CREATED,
  SALE_ESTIMATE_EDITED,
  SALE_ESTIMATE_DELETED,
  SALE_ESTIMATE_PDF_VIEWED,
  SALE_ESTIMATE_VIEWED,
  SALE_ESTIMATE_MAIL_SENT,
} from '../event-tracker';
import { events } from '@/common/events/events';

@Injectable()
export class SaleEstimateEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Report a committed approval without sharing customer or estimate fields. */
  @OnEvent(events.saleEstimate.onApproved)
  public onApproved({ trx }: ISaleEstimateApprovedEvent) {
    this.posthog.trackEventAfterCommit(trx, { event: 'Estimate approved' });
  }

  /** Report a committed rejection once the status change persists. */
  @OnEvent(events.saleEstimate.onRejected)
  public onRejected({ trx }: { trx: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, { event: 'Estimate rejected' });
  }

  /** The invoice form submits a validated source estimate when a conversion is saved. */
  @OnEvent(events.saleInvoice.onCreated)
  public onInvoiceCreated({ saleInvoiceDTO, trx }: ISaleInvoiceCreatedPayload) {
    if (!saleInvoiceDTO?.fromEstimateId) return;
    this.onConverted({ trx });
  }

  /** The standalone conversion command can also link an estimate to an existing invoice. */
  @OnEvent(events.saleEstimate.onConvertedToInvoice)
  public onConverted({
    trx,
    alreadyLinked,
  }: {
    trx?: Knex.Transaction;
    alreadyLinked?: boolean;
  }) {
    if (alreadyLinked) return;
    this.posthog.trackEventAfterCommit(trx, {
      event: 'Estimate converted to invoice',
    });
  }

  @OnEvent(events.saleEstimate.onCreated)
  public handleTrackEstimateCreatedEvent({}: ISaleEstimateCreatedPayload) {
    this.posthog.trackEvent({
      event: SALE_ESTIMATE_CREATED,
      properties: {},
    });
  }

  @OnEvent(events.saleEstimate.onEdited)
  public handleTrackEditedEstimateEvent({}: ISaleEstimateEditedPayload) {
    this.posthog.trackEvent({
      event: SALE_ESTIMATE_EDITED,
      properties: {},
    });
  }

  @OnEvent(events.saleEstimate.onDeleted)
  public handleTrackDeletedEstimateEvent({}: ISaleEstimateDeletedPayload) {
    this.posthog.trackEvent({
      event: SALE_ESTIMATE_DELETED,
      properties: {},
    });
  }

  @OnEvent(events.saleEstimate.onPdfViewed)
  public handleTrackPdfViewedEstimateEvent({}: ISaleEstimateDeletedPayload) {
    this.posthog.trackEvent({
      event: SALE_ESTIMATE_PDF_VIEWED,
      properties: {},
    });
  }

  @OnEvent(events.saleEstimate.onViewed)
  public handleTrackViewedEstimateEvent({}) {
    this.posthog.trackEvent({
      event: SALE_ESTIMATE_VIEWED,
      properties: {},
    });
  }

  @OnEvent(events.saleEstimate.onMailSent)
  public handleTrackMailSentEstimateEvent({}) {
    this.posthog.trackEvent({
      event: SALE_ESTIMATE_MAIL_SENT,
      properties: {},
    });
  }
}
