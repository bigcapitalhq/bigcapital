import { Inject } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { BankStatementCleanupService } from '../BankStatementCleanup.service';
import { BankStatementOCRImportService } from '../BankStatementOCRImport.service';
import { BankStatementStorageService } from '../BankStatementStorage.service';
import type { BankStatementOCRPreviewDto } from '../dtos/BankStatementOCRPreview.dto';
import {
  BankStatementImport,
  BankStatementImportStatus as Status,
} from '../models/BankStatementImport';
import { BankStatementImportRow } from '../models/BankStatementImportRow';
import type { ExtractionLifecycle } from '../providers/LlamaExtract.provider';
import { statementQueue, type StatementJob } from './BankStatementJobs';

@Processor(statementQueue)
export class BankStatementProcessor extends WorkerHost {
  /** Reconstructs the tenant context from the queue's identifier-only payload. */
  constructor(
    private readonly cls: ClsService,
    @Inject(BankStatementImport.name)
    private readonly drafts: TenantModelProxy<typeof BankStatementImport>,
    @Inject(BankStatementImportRow.name)
    private readonly rows: TenantModelProxy<typeof BankStatementImportRow>,
    private readonly uow: UnitOfWork,
    private readonly statements: BankStatementOCRImportService,
    private readonly storage: BankStatementStorageService,
    private readonly cleanup: BankStatementCleanupService,
  ) {
    super();
  }

  /** Keeps financial details and database errors out of BullMQ's persisted failure records. */
  async process(job: Job<StatementJob>): Promise<void> {
    const { organizationId, userId } = job.data;
    try {
      await this.cls.runWith(
        {},
        /** Resolve tenant proxies only after establishing this job's organization. */
        async () => {
          this.cls.set('organizationId', organizationId);
          this.cls.set('userId', userId);
          await this.cls.resolveProxyProviders();
          await this.runJob(job);
        },
      );
    } catch {
      throw new Error('Bank statement processing failed.');
    }
  }

  /** Applies expiration across attempts and allows redelivery to finish pending cleanup. */
  private async runJob(job: Job<StatementJob>): Promise<void> {
    const { name, data, attemptsStarted } = job;
    const owner = { id: data.importId, userId: data.userId };
    const draft = await this.drafts().query().findOne(owner);
    if (!draft) return;
    if (draft.expiresAt.getTime() <= Date.now()) {
      await this.cleanup.discard(draft.id, Status.Expired);
    } else if (name === 'scan' && data.attempt === draft.attempt) {
      if (draft.status === Status.Queued) {
        const claimed = await this.drafts()
          .query()
          .where({ ...owner, status: Status.Queued, attempt: data.attempt })
          .patch({ status: Status.Scanning });
        if (!claimed) return;
      } else if (draft.status !== Status.Scanning) {
        return this.cleanup.release(draft);
      } else if ((attemptsStarted ?? 1) <= 1) {
        return;
      }
      await this.scan(draft, job);
    } else if (name !== 'cleanup') {
      return;
    }
    const current = await this.drafts().query().findOne(owner);
    if (current) await this.cleanup.release(current);
  }

  /** Rejects writes by a worker whose draft has been cancelled, expired or retried. */
  private active(draft: BankStatementImport, trx?: Knex.Transaction) {
    return this.drafts()
      .query(trx)
      .where({ id: draft.id, attempt: draft.attempt, status: Status.Scanning })
      .where('expiresAt', '>', new Date());
  }

  /** Claims the single submission slot before the paid request and saves the resulting job for recovery. */
  private lifecycle(draft: BankStatementImport): ExtractionLifecycle {
    return {
      fileId: draft.providerFileId,
      jobId: draft.providerJobId,
      /** Stop polling as soon as a reviewer discards this statement. */
      isCancelled: async () => !(await this.active(draft).select('id').first()),
      /** A second worker cannot submit the same attempt after this write. */
      onFile: async (providerFileId) => {
        const saved = await this.active(draft)
          .whereNull('submittedAt')
          .patch({ providerFileId, submittedAt: new Date() });
        if (!saved) throw new Error('Statement submission unavailable.');
      },
      /** Save the provider job before polling, including when the first poll fails. */
      onJob: async (providerJobId) => {
        const saved = await this.active(draft)
          .whereNull('providerJobId')
          .patch({ providerJobId });
        if (!saved) throw new Error('Statement scan unavailable.');
      },
    };
  }

  /** Resumes a known job and leaves ambiguous paid submissions for explicit user retry. */
  private async scan(
    draft: BankStatementImport,
    job: Job<StatementJob>,
  ): Promise<void> {
    let preview: BankStatementOCRPreviewDto;
    try {
      if (draft.submittedAt && !draft.providerJobId) {
        throw new Error('Interrupted statement submission.');
      }
      const buffer = draft.providerJobId
        ? Buffer.alloc(0)
        : await this.storage.read(draft.fileKey);
      preview = await this.statements.extract(
        draft.accountId,
        { mimetype: draft.mimeType, buffer },
        undefined,
        this.lifecycle(draft),
      );
    } catch {
      await this.active(draft).patch({
        status: Status.Failed,
        errorMessage:
          'Could not scan the statement. Check the document before retrying.',
      });
      return;
    }
    try {
      await this.save(draft, preview);
    } catch (error) {
      // Redelivery can fetch the same provider job until the queue exhausts its retry budget.
      if (job.attemptsMade + 1 < (job.opts?.attempts ?? 1)) throw error;
      await this.active(draft).patch({
        status: Status.Failed,
        errorMessage: 'Could not save the extracted statement. Retry the scan.',
      });
    }
  }

  /** Commits all review rows and summary values atomically before releasing provider resources. */
  private async save(
    draft: BankStatementImport,
    preview: BankStatementOCRPreviewDto,
  ): Promise<void> {
    const { transactions, ...summary } = preview;
    await this.uow.withTransaction(
      /** Lock the active parent first so a late response cannot restore a discarded statement. */
      async (trx) => {
        const saved = await this.active(draft, trx).patch({
          ...summary,
          bankName: summary.bankName?.slice(0, 255) ?? null,
          status: Status.Ready,
          rowCount: transactions.length,
        });
        if (!saved || !transactions.length) return;
        await this.rows()
          .query(trx)
          .insertGraph(
            transactions.map(
              /** Preserve the printed order, including duplicated or malformed entries. */
              (row, rowIndex) => ({ ...row, rowIndex, importId: draft.id }),
            ),
          );
      },
    );
  }
}
