import { createHash } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import {
  BankStatementImport,
  BankStatementImportStatus as Status,
  statementScanErrors,
} from './models/BankStatementImport';
import { BankStatementReviewService } from './BankStatementReview.service';
import {
  statementConfig,
  type StatementConfig,
} from './BankStatementOCRImport.config';
import { BankStatementOCRImportService } from './BankStatementOCRImport.service';
import { BankStatementStorageService } from './BankStatementStorage.service';
import { BankStatementCleanupService } from './BankStatementCleanup.service';
import {
  BankStatementDraftDto,
  BankStatementDraftRowsDto,
} from './dtos/BankStatementDraft.dto';
import { statementQueue, type StatementJob } from './jobs/BankStatementJobs';

@Injectable()
export class BankStatementDraftService {
  /** Resolves every draft through the current tenant and the authenticated user. */
  constructor(
    @Inject(BankStatementImport.name)
    private readonly drafts: TenantModelProxy<typeof BankStatementImport>,
    private readonly reviews: BankStatementReviewService,
    @Inject(statementConfig.KEY) private readonly config: StatementConfig,
    @InjectQueue(statementQueue) private readonly queue: Queue<StatementJob>,
    private readonly cls: ClsService,
    private readonly uow: UnitOfWork,
    private readonly statements: BankStatementOCRImportService,
    private readonly storage: BankStatementStorageService,
    private readonly cleanup: BankStatementCleanupService,
  ) {}

  /** Fails closed when called without an authenticated workspace context. */
  private owner() {
    const userId = this.cls.get<number>('userId');
    const organizationId = this.cls.get<string>('organizationId');
    if (!userId || !organizationId) throw new UnauthorizedException();
    return { userId, organizationId };
  }

  /** Hides private documents immediately on expiry or cancellation even when cleanup is pending. */
  private visible(accountId: number, trx?: Knex.Transaction) {
    return this.drafts()
      .query(trx)
      .where({ accountId, userId: this.owner().userId })
      .whereNotIn('status', [Status.Cancelled, Status.Expired, Status.Uploaded])
      .where('expiresAt', '>', new Date());
  }

  /** Locks the owned draft for transactional edits when a transaction is supplied. */
  async getOwned(
    accountId: number,
    importId: number,
    trx?: Knex.Transaction,
  ): Promise<BankStatementImport> {
    const query = this.visible(accountId, trx).findById(importId);
    if (trx) query.forUpdate();
    const draft = await query;
    if (!draft) throw new NotFoundException('Statement draft not found.');
    return draft;
  }

  /** Lists a page of the caller's active drafts, newest first. */
  async list(
    accountId: number,
    before?: number,
  ): Promise<BankStatementDraftDto[]> {
    const query = this.visible(accountId).orderBy('id', 'desc').limit(50);
    if (before !== undefined) query.where('id', '<', before);
    return (await query).map(BankStatementDraftDto.from);
  }

  /** Reads a consistent revision and its rows for review. */
  async review(
    accountId: number,
    importId: number,
  ): Promise<BankStatementDraftRowsDto> {
    return this.uow.withTransaction(
      /** Serialize the read with edits to the same draft. */
      async (trx) => {
        const draft = await this.getOwned(accountId, importId, trx);
        if (draft.status !== Status.Ready)
          throw new ConflictException('Statement is not ready for review.');
        const { rows, review } = await this.reviews.evaluate(draft, trx);
        return BankStatementDraftRowsDto.from(draft.revision, rows, review);
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }

  /** Retrieves the private original only after checking ownership and expiration. */
  async document(accountId: number, importId: number) {
    const draft = await this.getOwned(accountId, importId);
    if (draft.status === Status.Posted || !draft.fileKey) {
      throw new NotFoundException('Statement document is no longer available.');
    }
    return {
      mimeType: draft.mimeType,
      buffer: await this.storage.read(draft.fileKey),
    };
  }

  /** Schedules expiration before storing the uploaded bytes and enqueuing a scan. */
  async upload(
    accountId: number,
    file: Express.Multer.File,
  ): Promise<BankStatementDraftDto> {
    await this.statements.requireBankAccount(accountId);
    const owner = this.owner();
    const fileKey = this.storage.createKey(owner.organizationId);
    const fileHash = createHash('sha256').update(file.buffer).digest('hex');
    const previous = await this.visible(accountId)
      .select('id')
      .where({ fileHash })
      .first();
    const expiresAt = new Date(
      Date.now() + this.config.draftExpiryDays * 86400000,
    );
    const draft = await this.drafts()
      .query()
      .insertAndFetch({
        accountId,
        userId: owner.userId,
        fileKey,
        mimeType: file.mimetype,
        fileName: file.originalname.slice(0, 255),
        fileHash,
        isRepeatedFile: Boolean(previous),
        status: Status.Uploaded,
        expiresAt,
      });
    const data = { ...owner, importId: draft.id, attempt: draft.attempt };
    try {
      await this.queue.add('expire', data, {
        delay: expiresAt.getTime() - Date.now() + 1000,
      });
    } catch {
      await this.drafts().query().deleteById(draft.id);
      throw new ServiceUnavailableException('Statement queue is unavailable.');
    }
    try {
      await this.storage.upload(fileKey, file);
    } catch {
      await this.cancel(draft);
      throw new ServiceUnavailableException('Statement upload failed.');
    }
    return this.enqueue(draft);
  }

  /** Starts another paid attempt only for an explicitly retried failed scan. */
  async retry(
    accountId: number,
    importId: number,
  ): Promise<BankStatementDraftDto> {
    if (!this.config.enabled)
      throw new ServiceUnavailableException(
        'Bank statement OCR is disabled or unconfigured.',
      );
    const draft = await this.getOwned(accountId, importId);
    if (draft.status !== Status.Failed)
      throw new ConflictException('Only failed scans can be retried.');
    await this.statements.requireBankAccount(accountId);
    await this.cleanup.release(draft);
    return this.enqueue(draft);
  }

  /** Claims the next attempt atomically and keeps the source available if Redis rejects the job. */
  private async enqueue(
    draft: BankStatementImport,
  ): Promise<BankStatementDraftDto> {
    const attempt = draft.status === Status.Uploaded ? 1 : draft.attempt + 1;
    const changed = await this.drafts()
      .query()
      .where({ id: draft.id, status: draft.status, attempt: draft.attempt })
      .where('expiresAt', '>', new Date())
      .patch({
        attempt,
        status: Status.Queued,
        errorMessage: null,
        submittedAt: null,
      });
    if (!changed) throw new ConflictException('Statement scan has changed.');
    const data = { ...this.owner(), importId: draft.id, attempt };
    try {
      await this.queue.add('scan', data, {
        jobId: [data.organizationId, draft.id, attempt].join('-'),
      });
    } catch {
      await this.drafts()
        .query()
        .where({ id: draft.id, attempt, status: Status.Queued })
        .patch({
          status: Status.Failed,
          errorMessage: statementScanErrors.QUEUE_FAILED,
        });
    }
    return BankStatementDraftDto.from(
      await this.getOwned(draft.accountId, draft.id),
    );
  }

  /** Makes a draft inaccessible first and retries any failed external deletion in the background. */
  async cancel(draft: BankStatementImport): Promise<void> {
    await this.cleanup.discard(draft.id, Status.Cancelled);
    const cancelled = await this.drafts().query().findById(draft.id);
    if (!cancelled) return;
    await this.releaseOrQueue(cancelled);
  }

  /** Retry deletion separately so an external outage cannot invalidate a committed post. */
  async releaseOrQueue(draft: BankStatementImport): Promise<void> {
    try {
      await this.cleanup.release(draft);
    } catch {
      await this.queue.add('cleanup', {
        ...this.owner(),
        importId: draft.id,
        attempt: draft.attempt,
      });
    }
  }
}
