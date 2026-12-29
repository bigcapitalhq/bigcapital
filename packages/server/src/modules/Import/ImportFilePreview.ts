import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import type {
  ImportFilePreviewPOJO,
  ImportPreviewedPayload,
} from './interfaces';
import { ImportFileProcess } from './ImportFileProcess';
import { ImportAls } from './ImportALS';
import { TENANCY_DB_CONNECTION } from '../Tenancy/TenancyDB/TenancyDB.constants';

@Injectable()
export class ImportFilePreview {
  /**
   * Connect trial imports to the tenant transaction and import event bus.
   */
  constructor(
    private readonly importFile: ImportFileProcess,
    private readonly importAls: ImportAls,
    private readonly eventEmitter: EventEmitter2,

    @Inject(TENANCY_DB_CONNECTION)
    private readonly tenantKnex: () => Knex,
  ) {}

  /**
   * Publishes the preview after rollback and outside the trial import's async scope.
   * @param {string} importId -
   * @returns {Promise<ImportFilePreviewPOJO>}
   */
  public async preview(importId: string): Promise<ImportFilePreviewPOJO> {
    const meta = await this.importAls.runPreview(
      /**
       * Suppress row-level tracking only while processing the trial import.
       */
      () => this.previewAlsRun(importId),
    );
    this.eventEmitter.emit(events.import.onPreviewed, {
      importId,
      meta,
    } satisfies ImportPreviewedPayload);
    return meta;
  }

  /**
   * Rolls back the trial import and returns only its public summary.
   */
  public async previewAlsRun(importId: string): Promise<ImportFilePreviewPOJO> {
    const trx = await this.tenantKnex().transaction({
      isolationLevel: 'read uncommitted',
    });

    const { meta } = await this.importFile.import(importId, trx);

    // Rollback the successed transaction.
    await trx.rollback();

    return meta;
  }
}
