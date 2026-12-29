import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import {
  deleteImportFile,
  getResourceColumns,
  readImportFile,
  sanitizeResourceName,
  validateSheetEmpty,
} from './_utils';
import { validateImportFileMagicBytes } from './ImportMulter.utils';
import { ResourceService } from '../Resource/ResourceService';
import { ImportFileCommon } from './ImportFileCommon';
import { ImportFileDataValidator } from './ImportFileDataValidator';
import type {
  ImportFileUploadedPayload,
  ImportFileUploadPOJO,
  ImportFormat,
} from './interfaces';
import { parseSheetData } from './sheet_utils';
import { ImportModel } from './models/Import';
import { TenancyContext } from '../Tenancy/TenancyContext.service';

@Injectable()
export class ImportFileUploadService {
  /**
   * Connect upload validation and storage to the import event bus.
   */
  constructor(
    private resourceService: ResourceService,
    private importFileCommon: ImportFileCommon,
    private importValidator: ImportFileDataValidator,
    private tenancyContext: TenancyContext,
    private readonly eventEmitter: EventEmitter2,

    @Inject(ImportModel.name)
    private readonly importModel: typeof ImportModel,
  ) {}

  /**
   * Stores the uploaded file and reports its validated resource and column count.
   * Deletes the file if an error occurs during the import process.
   * @param {string} resourceName - Resource name.
   * @param {string} filename - File name.
   * @param {Record<string, number | string>} params
   * @param format - Format associated with the accepted MIME type.
   * @returns {Promise<ImportFileUploadPOJO>}
   */
  public async import(
    resourceName: string,
    filename: string,
    params: Record<string, number | string>,
    format: ImportFormat,
  ): Promise<ImportFileUploadPOJO> {
    try {
      const result: ImportFileUploadPOJO = await this.importUnhandled(
        resourceName,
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
    } catch (err) {
      deleteImportFile(filename);
      throw err;
    }
  }

  /**
   * Reads the imported file and stores the import file meta under unqiue id.
   * @param {number} tenantId - Tenant id.
   * @param {string} resource - Resource name.
   * @param {string} filePath - File path.
   * @param {string} fileName - File name.
   * @returns {Promise<ImportFileUploadPOJO>}
   */
  public async importUnhandled(
    resourceName: string,
    filename: string,
    params: Record<string, number | string>,
  ): Promise<ImportFileUploadPOJO> {
    const resource = sanitizeResourceName(resourceName);
    const resourceMeta = this.resourceService.getResourceMeta(resource);
    // Throw service error if the resource does not support importing.
    this.importValidator.validateResourceImportable(resourceMeta);

    // Reads the imported file into buffer.
    const buffer = await readImportFile(filename);

    // Guard against MIME-type spoofing by verifying actual file magic bytes.
    await validateImportFileMagicBytes(buffer);

    // Parse the buffer file to array data.
    const [sheetData, sheetColumns] = parseSheetData(buffer);
    const coumnsStringified = JSON.stringify(sheetColumns);

    // Throws service error if the sheet data is empty.
    validateSheetEmpty(sheetData);

    try {
      // Validates the params Yup schema.
      await this.importFileCommon.validateParamsSchema(resource, params);

      // Validates importable params asyncly.
      await this.importFileCommon.validateParams(resource, params);
    } catch (error) {
      throw error;
    }
    const _params = await this.importFileCommon.transformParams(
      resource,
      params,
    );
    const paramsStringified = JSON.stringify(_params);

    const tenant = await this.tenancyContext.getTenant();
    const tenantId = tenant.id;

    // Store the import model with related metadata.
    const importFile = await this.importModel.query().insert({
      filename,
      resource,
      tenantId,
      importId: filename,
      columns: coumnsStringified,
      params: paramsStringified,
    });
    const resourceColumnsMap =
      await this.resourceService.getResourceFields2(resource);
    const resourceColumns = getResourceColumns(resourceColumnsMap);

    return {
      import: {
        importId: importFile.importId,
        resource: importFile.resource,
      },
      sheetColumns,
      resourceColumns,
    };
  }
}
