import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import {
  IBillCreatedPayload,
  IBillEditedPayload,
  IBIllEventDeletedPayload,
} from '../../Bills/Bills.types';
import { EventTrackerService } from '../EventTracker.service';
import {
  BILL_CREATED,
  BILL_OPENED,
  BILL_VIEWED,
  BILL_EDITED,
  BILL_DELETED,
} from '../event-tracker';
import { events } from '@/common/events/events';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class BillEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Records the bill created event after commit. */
  @OnEvent(events.bill.onCreated)
  public handleTrackBillCreatedEvent(payload: IBillCreatedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: BILL_CREATED,
      properties: {},
    });
    if (payload.bill?.isOpen) this.trackOpened(payload);
  }

  /** Records the bill edited event after commit. */
  @OnEvent(events.bill.onEdited)
  public handleTrackEditedBillEvent(payload: IBillEditedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: BILL_EDITED,
      properties: {},
    });
    if (payload.bill?.isOpen && !payload.oldBill?.isOpen)
      this.trackOpened(payload);
  }

  /** Records the bill deleted event after commit. */
  @OnEvent(events.bill.onDeleted)
  public handleTrackDeletedBillEvent(payload: IBIllEventDeletedPayload) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: BILL_DELETED,
      properties: {},
    });
  }

  /** Records the bill opened event. */
  @OnEvent(events.bill.onOpened)
  trackOpened({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BILL_OPENED,
      properties: {},
    });
  }

  /** Records the bill viewed event. */
  @OnEvent(events.bill.onViewed)
  trackViewed() {
    this.posthog.trackEvent({ event: BILL_VIEWED, properties: {} });
  }
}
