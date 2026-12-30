import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ISaleEstimateCreatedPayload,
  ISaleEstimateEditedPayload,
  ISaleEstimateDeletedPayload,
} from '../../SaleEstimates/types/SaleEstimates.types';
import { EventTrackerService } from '../EventTracker.service';
import {
  SALE_ESTIMATE_CREATED,
  SALE_ESTIMATE_DELIVERED,
  SALE_ESTIMATE_APPROVED,
  SALE_ESTIMATE_REJECTED,
  SALE_ESTIMATE_CONVERTED_TO_INVOICE,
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

  /** Records the sale estimate created event after commit. */
  @OnEvent(events.saleEstimate.onCreated)
  public handleTrackEstimateCreatedEvent(payload: ISaleEstimateCreatedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: SALE_ESTIMATE_CREATED,
      properties: {},
    });
    if (payload.saleEstimate?.isDelivered) this.trackDelivered(payload);
  }

  /** Records the sale estimate edited event after commit. */
  @OnEvent(events.saleEstimate.onEdited)
  public handleTrackEditedEstimateEvent(payload: ISaleEstimateEditedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: SALE_ESTIMATE_EDITED,
      properties: {},
    });
    if (
      payload.saleEstimate?.isDelivered &&
      !payload.oldSaleEstimate?.isDelivered
    )
      this.trackDelivered(payload);
  }

  /** Records the sale estimate deleted event after commit. */
  @OnEvent(events.saleEstimate.onDeleted)
  public handleTrackDeletedEstimateEvent(payload: ISaleEstimateDeletedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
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

  /** Records the sale estimate delivered event. */
  @OnEvent(events.saleEstimate.onDelivered)
  trackDelivered({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: SALE_ESTIMATE_DELIVERED,
      properties: {},
    });
  }

  /** Records the sale estimate approved event. */
  @OnEvent(events.saleEstimate.onApproved)
  trackApproved({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: SALE_ESTIMATE_APPROVED,
      properties: {},
    });
  }

  /** Records the sale estimate rejected event. */
  @OnEvent(events.saleEstimate.onRejected)
  trackRejected({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: SALE_ESTIMATE_REJECTED,
      properties: {},
    });
  }

  /** Records the sale estimate converted to invoice event. */
  @OnEvent(events.saleEstimate.onConvertedToInvoice)
  trackConvertedToInvoice({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: SALE_ESTIMATE_CONVERTED_TO_INVOICE,
      properties: {},
    });
  }
}
