import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  IManualJournalEventCreatedPayload,
  IManualJournalEventEditedPayload,
  IManualJournalEventDeletedPayload,
} from '../../ManualJournals/types/ManualJournals.types';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import {
  MANUAL_JOURNAL_CREATED,
  MANUAL_JOURNAL_PUBLISHED,
  MANUAL_JOURNAL_EDITED,
  MANUAL_JOURNAL_DELETED,
} from '../event-tracker';

@Injectable()
export class ManualJournalEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Records the manual journal created event after commit. */
  @OnEvent(events.manualJournals.onCreated)
  public handleTrackManualJournalCreatedEvent(
    payload: IManualJournalEventCreatedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: MANUAL_JOURNAL_CREATED,
      properties: {},
    });
    if (payload.manualJournal?.isPublished) this.trackPublished(payload);
  }

  /** Records the manual journal edited event after commit. */
  @OnEvent(events.manualJournals.onEdited)
  public handleTrackEditedManualJournalEvent(
    payload: IManualJournalEventEditedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: MANUAL_JOURNAL_EDITED,
      properties: {},
    });
    if (
      payload.manualJournal?.isPublished &&
      !payload.oldManualJournal?.isPublished
    )
      this.trackPublished(payload);
  }

  /** Records the manual journal deleted event after commit. */
  @OnEvent(events.manualJournals.onDeleted)
  public handleTrackDeletedManualJournalEvent(
    payload: IManualJournalEventDeletedPayload,
  ) {
    this.posthog.trackEventAfterCommit(payload.trx, {
      event: MANUAL_JOURNAL_DELETED,
      properties: {},
    });
  }

  /** Records the manual journal published event. */
  @OnEvent(events.manualJournals.onPublished)
  trackPublished({ trx }: { trx?: Knex.Transaction }) {
    this.posthog.trackEventAfterCommit(trx, {
      event: MANUAL_JOURNAL_PUBLISHED,
      properties: {},
    });
  }
}
