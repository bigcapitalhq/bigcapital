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

  public commit(importId: string): Promise<ImportFilePreviewPOJO> {
    return this.importAls.runCommit(async () => {
      const { meta, replayed } = await this.uow.withTransaction((trx) =>
        this.commitOnce(importId, trx),
      );

      if (!replayed) {
        const payload: IImportFileCommitedEventPayload = { meta, importId };
        await this.eventEmitter.emitAsync(
          events.import.onImportCommitted,
          payload,
        );
      }
      return meta;
    });
  }

  private async commitOnce(
    importId: string,
    trx: Knex.Transaction,
  ): Promise<{ meta: ImportFilePreviewPOJO; replayed: boolean }> {
    // The upsert locks this import ID until both the rows and summary commit.
    await trx<ImportCommitResult>(IMPORT_COMMIT_RESULTS)
      .insert({ importId })
      .onConflict('importId')
      .merge(['importId']);

    const record = await trx<ImportCommitResult>(IMPORT_COMMIT_RESULTS)
      .where({ importId })
      .first('result');
    if (record?.result != null) {
      return { meta: JSON.parse(record.result), replayed: true };
    }

    const meta = await this.importFile.import(importId, trx);
    await trx<ImportCommitResult>(IMPORT_COMMIT_RESULTS)
      .where({ importId })
      .update({ result: JSON.stringify(meta) });
    return { meta, replayed: false };
  }
}
