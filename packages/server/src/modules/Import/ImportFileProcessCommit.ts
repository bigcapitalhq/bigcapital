import type { Knex } from 'knex';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type {
  IImportFileCommitedEventPayload,
  ImportFilePreviewPOJO,
} from './interfaces';
import { ImportFileProcess } from './ImportFileProcess';
import { ImportAls } from './ImportALS';
import { Injectable } from '@nestjs/common';
import { events } from '@/common/events/events';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';

interface ImportCommitResult {
  importId: string;
  result: string | null;
}

const IMPORT_COMMIT_RESULTS = 'import_commit_results';

@Injectable()
export class ImportFileProcessCommit {
  constructor(
    private readonly importFile: ImportFileProcess,
    private readonly importAls: ImportAls,
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * Publishes the import parameters only after a new import has committed.
   */
  public commit(importId: string): Promise<ImportFilePreviewPOJO> {
    return this.importAls.runCommit(async () => {
      const { meta, event } = await this.uow.withTransaction((trx) =>
        this.commitOnce(importId, trx),
      );

      if (event) {
        await this.eventEmitter.emitAsync(
          events.import.onImportCommitted,
          event,
        );
      }
      return meta;
    });
  }

  /**
   * Stores the summary once and skips downstream work when replaying it.
   */
  private async commitOnce(
    importId: string,
    trx: Knex.Transaction,
  ): Promise<{
    meta: ImportFilePreviewPOJO;
    event?: IImportFileCommitedEventPayload;
  }> {
    // The upsert locks this import ID until both the rows and summary commit.
    await trx<ImportCommitResult>(IMPORT_COMMIT_RESULTS)
      .insert({ importId })
      .onConflict('importId')
      .merge(['importId']);

    const record = await trx<ImportCommitResult>(IMPORT_COMMIT_RESULTS)
      .where({ importId })
      .first('result');
    if (record?.result != null) {
      return { meta: JSON.parse(record.result) };
    }

    const { meta, params } = await this.importFile.import(importId, trx);
    await trx<ImportCommitResult>(IMPORT_COMMIT_RESULTS)
      .where({ importId })
      .update({ result: JSON.stringify(meta) });
    return { meta, event: { importId, meta, params } };
  }
}
