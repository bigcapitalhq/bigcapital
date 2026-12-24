import { ImportFileUploadService } from './ImportFileUpload';
import { ImportFileMapping } from './ImportFileMapping';
import type {
  ImportColumnsMappedPayload,
  ImportFileUploadedPayload,
  ImportFormat,
  ImportMappingAttr,
  ImportPreviewedPayload,
} from './interfaces';
import { ImportFilePreview } from './ImportFilePreview';
import { ImportSampleService } from './ImportSample';
import { ImportFileMeta } from './ImportFileMeta';
import { ImportFileProcessCommit } from './ImportFileProcessCommit';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';

@Injectable()
export class ImportResourceApplication {
  /** Publish file-level milestones only after each import operation succeeds. */
  constructor(
    private readonly importFileService: ImportFileUploadService,
    private readonly importMappingService: ImportFileMapping,
    private readonly importFilePreviewService: ImportFilePreview,
    private readonly importSampleService: ImportSampleService,
    private readonly importMetaService: ImportFileMeta,
    private readonly importProcessCommit: ImportFileProcessCommit,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Stores the uploaded file and reports its validated resource and column count.
   * @param {string} resource - Resource name.
   * @param {string} filename - File name.
   * @param format - Format associated with the accepted MIME type.
   * @returns {Promise<ImportFileUploadPOJO>}
   */
  public async import(
    resource: string,
    filename: string,
    params: Record<string, any>,
    format: ImportFormat,
  ) {
    const result = await this.importFileService.import(
      resource,
      filename,
      params,
    );
    this.eventEmitter.emit(events.import.onFileUploaded, {
      importId: result.import.importId,
      resource: result.import.resource,
      format,
      columnCount: result.sheetColumns.length,
    } satisfies ImportFileUploadedPayload);
    return result;
  }

  /**
   * Saves the column mapping and reports its size without sharing column names.
   * @param {string} importId - Import id.
   * @param {ImportMappingAttr[]} maps
   */
  public async mapping(importId: string, maps: ImportMappingAttr[]) {
    const result = await this.importMappingService.mapping(importId, maps);
    this.eventEmitter.emit(events.import.onColumnsMapped, {
      importId: result.import.importId,
      resource: result.import.resource,
      mappedColumnsCount: maps.length,
    } satisfies ImportColumnsMappedPayload);
    return result;
  }

  /**
   * Publishes the preview after rollback and outside the trial import's async scope.
   * @param {string} importId - Import id.
   * @returns {Promise<ImportFilePreviewPOJO>}
   */
  public async preview(importId: string) {
    const meta = await this.importFilePreviewService.preview(importId);
    this.eventEmitter.emit(events.import.onPreviewed, {
      importId,
      meta,
    } satisfies ImportPreviewedPayload);
    return meta;
  }

  /**
   * Process the import file sheet through service for creating entities.
   * @param {number} importId
   * @returns {Promise<ImportFilePreviewPOJO>}
   */
  public async process(importId: string) {
    return this.importProcessCommit.commit(importId);
  }

  /**
   * Retrieves the import meta of the given import id.
   * @param {string} importId - Import id.
   * @returns {}
   */
  public importMeta(importId: string) {
    return this.importMetaService.getImportMeta(importId);
  }

  /**
   * Retrieves the csv/xlsx sample sheet of the given
   * @param {number} resource - Resource name.
   */
  public sample(resource: string, format: 'csv' | 'xlsx' = 'csv') {
    return this.importSampleService.sample(resource, format);
  }
}
