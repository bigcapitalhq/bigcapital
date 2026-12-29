import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import {
  BankStatementImport,
  BankStatementImportStatus as Status,
} from './models/BankStatementImport';
import { BankStatementImportRow } from './models/BankStatementImportRow';
import { BankStatementStorageService } from './BankStatementStorage.service';
import { LlamaExtractProvider } from './providers/LlamaExtract.provider';

@Injectable()
export class BankStatementCleanupService {
  /** Coordinates removal of temporary records and the two external copies. */
  constructor(
    @Inject(BankStatementImport.name)
    private readonly drafts: TenantModelProxy<typeof BankStatementImport>,
    @Inject(BankStatementImportRow.name)
    private readonly rows: TenantModelProxy<typeof BankStatementImportRow>,
    private readonly uow: UnitOfWork,
    private readonly storage: BankStatementStorageService,
    private readonly provider: LlamaExtractProvider,
  ) {}

  /** Erases the review data and prevents any in-flight result from making this draft visible again. */
  async discard(
    id: number,
    status: Status.Cancelled | Status.Expired,
  ): Promise<void> {
    await this.uow.withTransaction(
      /** Lock the parent before deleting children in the same order as scan and edit transactions. */
      async (trx) => {
        const query = this.drafts().query(trx).findById(id);
        if (status === Status.Cancelled)
          query.whereNot('status', Status.Posted);
        const changed = await query.patch({
          status,
          fileName: '',
          fileHash: '',
          bankName: null,
          currencyCode: null,
          statementStartDate: null,
          statementEndDate: null,
          openingBalance: null,
          closingBalance: null,
          rowCount: 0,
          usage: null,
          errorMessage: null,
          posting: null,
          batch: null,
          postedAt: null,
        });
        if (!changed && status === Status.Cancelled) {
          throw new ConflictException(
            'A posted statement cannot be cancelled.',
          );
        }
        if (changed)
          await this.rows().query(trx).where('importId', id).delete();
      },
    );
  }

  /** Releases provider resources after a committed scan and removes discarded drafts after private storage cleanup. */
  async release(draft: BankStatementImport): Promise<void> {
    const removed =
      draft.status === Status.Cancelled || draft.status === Status.Expired;
    const posted = draft.status === Status.Posted;
    if (
      !removed &&
      !posted &&
      draft.status !== Status.Ready &&
      draft.status !== Status.Failed
    )
      return;
    const released = await this.provider.release(
      draft.providerFileId,
      draft.providerJobId,
      draft.status !== Status.Ready && !posted,
    );
    if ((removed || posted) && draft.fileKey) {
      await this.storage.remove(draft.fileKey);
    }
    if (!released)
      throw new ServiceUnavailableException(
        'Statement cleanup requires another attempt.',
      );
    const query = this.drafts()
      .query()
      .where({ id: draft.id, attempt: draft.attempt });
    if (removed) {
      await query.delete();
    } else if (posted) {
      await query
        .where({ status: Status.Posted })
        .patch({ fileKey: null, providerFileId: null, providerJobId: null });
    } else if (draft.providerFileId || draft.providerJobId) {
      await query.patch({ providerFileId: null, providerJobId: null });
    }
  }
}
