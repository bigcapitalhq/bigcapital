import { ImportFileUploadService } from './ImportFileUpload';
import { ImportFileMapping } from './ImportFileMapping';
import type { ImportFormat, ImportMappingAttr } from './interfaces';
import { ImportFilePreview } from './ImportFilePreview';
import { ImportSampleService } from './ImportSample';
import { ImportFileMeta } from './ImportFileMeta';
import { ImportFileProcessCommit } from './ImportFileProcessCommit';
import { Injectable } from '@nestjs/common';

@Injectable()
export class ImportResourceApplication {
  /**
   * Delegate each import operation to the service responsible for its lifecycle.
   */
  constructor(
    private readonly importFileService: ImportFileUploadService,
    private readonly importMappingService: ImportFileMapping,
    private readonly importFilePreviewService: ImportFilePreview,
    private readonly importSampleService: ImportSampleService,
    private readonly importMetaService: ImportFileMeta,
    private readonly importProcessCommit: ImportFileProcessCommit,
  ) {}

  /**
   * Passes the uploaded file and its accepted format to the upload service.
   * @param {string} resource - Resource name.
   * @param {string} filename - File name.
   * @param format - Format associated with the accepted MIME type.
   * @returns {Promise<ImportFileUploadPOJO>}
   */
  public import(
    resource: string,
    filename: string,
    params: Record<string, any>,
    format: ImportFormat,
  ) {
    return this.importFileService.import(resource, filename, params, format);
  }

  /**
   * Passes the column mapping to the mapping service for validation and storage.
   * @param {string} importId - Import id.
   * @param {ImportMappingAttr[]} maps
   */
  public mapping(importId: string, maps: ImportMappingAttr[]) {
    return this.importMappingService.mapping(importId, maps);
  }

  /**
   * Returns the preview summary after the trial import has rolled back.
   * @param {string} importId - Import id.
   * @returns {Promise<ImportFilePreviewPOJO>}
   */
  public preview(importId: string) {
    return this.importFilePreviewService.preview(importId);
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
