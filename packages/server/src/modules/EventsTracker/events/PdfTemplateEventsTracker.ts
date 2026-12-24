import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import {
  PDF_TEMPLATE_CREATED,
  PDF_TEMPLATE_EDITED,
  PDF_TEMPLATE_DELETED,
  PDF_TEMPLATE_ASSIGNED_DEFAULT,
} from '../event-tracker';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';

interface TemplateChange {
  customized: boolean;
  trx: Knex.Transaction;
}

@Injectable()
export class PdfTemplateEventsTracker {
  /** Record template operations with the active workspace identity. */
  constructor(public readonly posthog: EventTrackerService) {}

  /** Count template creation and initial design choices after commit. */
  @OnEvent(events.pdfTemplate.onCreated)
  public handleTrackPdfTemplateCreatedEvent(change: TemplateChange) {
    this.trackTemplateChange(change, PDF_TEMPLATE_CREATED);
  }

  /** Distinguish modifications to the design from a rename alone. */
  @OnEvent(events.pdfTemplate.onEdited)
  public handleTrackEditedPdfTemplateEvent(change: TemplateChange) {
    this.trackTemplateChange(change, PDF_TEMPLATE_EDITED);
  }

  /** Keep the existing lifecycle events and count customization without collecting attributes. */
  private trackTemplateChange(
    { trx, customized }: TemplateChange,
    event: string,
  ) {
    this.posthog.trackEventAfterCommit(trx, { event });
    if (customized) {
      this.posthog.trackEventAfterCommit(trx, { event: 'Template customized' });
    }
  }

  /** Record a template deletion. */
  @OnEvent(events.pdfTemplate.onDeleted)
  public handleTrackDeletedPdfTemplateEvent({}) {
    this.posthog.trackEvent({
      event: PDF_TEMPLATE_DELETED,
      properties: {},
    });
  }

  /** Record selection of the default template. */
  @OnEvent(events.pdfTemplate.onAssignedDefault)
  public handleTrackAssignedAsDefaultPdfTemplateEvent({}) {
    this.posthog.trackEvent({
      event: PDF_TEMPLATE_ASSIGNED_DEFAULT,
      properties: {},
    });
  }
}
