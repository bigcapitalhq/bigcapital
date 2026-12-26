import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { v5 as uuidv5 } from 'uuid';
import { events } from '@/common/events/events';
import type {
  IImportFileCommitedEventPayload,
  ImportColumnsMappedPayload,
  ImportFailedPayload,
  ImportFileUploadedPayload,
  ImportPreviewedPayload,
} from '@/modules/Import/interfaces';
import { EventTrackerService } from '../EventTracker.service';
import {
  IMPORT_COLUMNS_MAPPED,
  IMPORT_COMMITTED,
  IMPORT_FAILED,
  IMPORT_FILE_UPLOADED,
  IMPORT_PREVIEWED,
} from '../event-tracker';

/** Correlate the stages of one file without exposing its storage filename as the import ID. */
function importKey(importId: string): string {
  return uuidv5(`urn:bigcapital:import:${importId}`, uuidv5.URL);
}

/** Select aggregate record counts, excluding error details, unmapped headers and import parameters. */
function summaryProperties({ importId, meta }: ImportPreviewedPayload) {
  return {
    importKey: importKey(importId),
    resource: meta.resource,
    totalCount: meta.totalCount,
    skippedCount: meta.skippedCount,
    errorsCount: meta.errorsCount,
    unmappedColumnsCount: meta.unmappedColumnsCount,
  };
}

@Injectable()
export class ImportEventsTracker {
  /** Use the shared tracker for workspace attribution and preview suppression. */
  constructor(private readonly tracker: EventTrackerService) {}

  /** Count accepted uploads without file names or sheet headers. */
  @OnEvent(events.import.onFileUploaded)
  onFileUploaded({
    importId,
    resource,
    format,
    columnCount,
  }: ImportFileUploadedPayload) {
    return this.tracker.trackEvent({
      event: IMPORT_FILE_UPLOADED,
      properties: {
        importKey: importKey(importId),
        resource,
        format,
        columnCount,
      },
    });
  }

  /** Measure saved mappings without revealing source or target fields. */
  @OnEvent(events.import.onColumnsMapped)
  onColumnsMapped({
    importId,
    resource,
    mappedColumnsCount,
  }: ImportColumnsMappedPayload) {
    return this.tracker.trackEvent({
      event: IMPORT_COLUMNS_MAPPED,
      properties: {
        importKey: importKey(importId),
        resource,
        mappedColumnsCount,
      },
    });
  }

  /** Give automatic refetches of the same preview counts a stable capture ID. */
  @OnEvent(events.import.onPreviewed)
  onPreviewed(payload: ImportPreviewedPayload) {
    const properties = {
      ...summaryProperties(payload),
      readyCount: payload.meta.createdCount,
    };
    return this.tracker.trackEvent({
      event: IMPORT_PREVIEWED,
      uuid: uuidv5(JSON.stringify(properties), properties.importKey),
      properties,
    });
  }

  /** Count only the original post-commit notification, never a replay of its cached response. */
  @OnEvent(events.import.onImportCommitted)
  onCommitted(payload: IImportFileCommitedEventPayload) {
    return this.tracker.trackEvent({
      event: IMPORT_COMMITTED,
      properties: {
        ...summaryProperties(payload),
        createdCount: payload.meta.createdCount,
      },
    });
  }

  /** Keep request failures separate from individual records skipped during a successful import. */
  @OnEvent(events.import.onFailed)
  onFailed({ stage, errorCode, importId, resource }: ImportFailedPayload) {
    return this.tracker.trackEvent({
      event: IMPORT_FAILED,
      properties: {
        stage,
        errorCode,
        ...(importId && { importKey: importKey(importId) }),
        ...(resource && { resource }),
      },
    });
  }
}
