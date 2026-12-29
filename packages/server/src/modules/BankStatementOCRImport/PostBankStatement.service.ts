import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { isEqual } from 'lodash';
import { events } from '@/common/events/events';
import { CreateUncategorizedTransactionService } from '@/modules/BankingCategorize/commands/CreateUncategorizedTransaction.service';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import type { IImportFileCommitedEventPayload } from '@/modules/Import/interfaces';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { BankStatementDraftService } from './BankStatementDraft.service';
import { BankStatementReviewService } from './BankStatementReview.service';
import type {
  BankStatementReceiptDto,
  PostBankStatementDto,
} from './dtos/PostBankStatement.dto';
import {
  BankStatementImport,
  BankStatementImportStatus as Status,
} from './models/BankStatementImport';
import { BankStatementImportRow } from './models/BankStatementImportRow';

interface PostingResult {
  receipt: BankStatementReceiptDto;
  committed?: BankStatementImport;
}

@Injectable()
export class PostBankStatementService {
  private readonly logger = new Logger(PostBankStatementService.name);

  /** Uses the bank feed's normal write path and the same tenant transaction for all selected rows. */
  constructor(
    private readonly drafts: BankStatementDraftService,
    private readonly reviews: BankStatementReviewService,
    private readonly writer: CreateUncategorizedTransactionService,
    private readonly uow: UnitOfWork,
    private readonly events: EventEmitter2,
    @Inject(BankStatementImport.name)
    private readonly imports: TenantModelProxy<typeof BankStatementImport>,
    @Inject(BankStatementImportRow.name)
    private readonly rows: TenantModelProxy<typeof BankStatementImportRow>,
  ) {}

  /** Commits once, then publishes the new batch for recognition and removes the private original. */
  async post(
    accountId: number,
    importId: number,
    request: PostBankStatementDto,
  ): Promise<BankStatementReceiptDto> {
    let result: PostingResult;
    try {
      result = await this.uow.withTransaction(
        /** Keep the draft locked from revision validation through the final receipt write. */
        (trx) => this.commit(accountId, importId, request, trx),
        undefined,
        IsolationLevel.READ_COMMITTED,
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException(
        'Could not post the statement. Retry the same revision.',
      );
    }
    if (result.committed) {
      await this.afterCommit(result.committed);
    }
    return result.receipt;
  }

  /** Replays a matching receipt or validates the current revision under the destination account lock. */
  private async commit(
    accountId: number,
    importId: number,
    request: PostBankStatementDto,
    trx: Knex.Transaction,
  ): Promise<PostingResult> {
    const draft = await this.drafts.getOwned(accountId, importId, trx);
    if (draft.revision !== request.revision) {
      throw new ConflictException(
        'The statement changed. Reload it before posting.',
      );
    }
    const confirmations = [...(request.confirmedDuplicateRowIds ?? [])].sort(
      /** Confirmation order does not change the selected set. */
      (a, b) => a - b,
    );
    if (draft.status === Status.Posted) {
      if (!draft.posting || !draft.batch || !draft.postedAt) {
        throw new ConflictException(
          'This statement was already posted. Its receipt is no longer available.',
        );
      }
      if (!isEqual(confirmations, draft.posting.confirmedDuplicateRowIds)) {
        throw new ConflictException(
          'This statement was posted with a different selection.',
        );
      }
      return { receipt: await this.receipt(draft, trx) };
    }
    if (draft.status !== Status.Ready) {
      throw new ConflictException('The statement is not ready for posting.');
    }

    const { rows, currencyCode, review } = await this.reviews.evaluate(
      draft,
      trx,
      request,
    );
    const { summary } = review;
    if (!summary.canPost) {
      throw new UnprocessableEntityException({
        message: 'Resolve the statement review errors before posting.',
        errors: summary.errors,
        rows: review.rows.flatMap(
          /** Report only blocking row IDs and codes, never the statement contents. */
          (row) =>
            row.isSelected && row.validationErrors.length
              ? [{ id: row.id, errors: row.validationErrors }]
              : [],
        ),
      });
    }

    const batch = randomUUID();
    for (const [index, row] of rows.entries()) {
      if (!review.rows[index].isSelected) continue;
      const transaction = await this.writer.create(
        {
          accountId,
          currencyCode,
          batch,
          pending: false,
          date: row.date,
          amount: row.amount,
          description: row.description,
          referenceNo: row.referenceNo,
        },
        trx,
      );
      await this.rows()
        .query(trx)
        .where({ id: row.id, importId })
        .patch({ transactionId: transaction.id })
        .throwIfNotFound();
    }

    const committed = await this.imports()
      .query(trx)
      .where('expiresAt', '>', new Date())
      .patchAndFetchById(importId, {
        status: Status.Posted,
        batch,
        postedAt: new Date(),
        posting: {
          postedCount: summary.selectedCount,
          skippedCount: summary.skippedCount,
          totalDeposits: summary.totalDeposits,
          totalWithdrawals: summary.totalWithdrawals,
          confirmedDuplicateRowIds: confirmations,
        },
      });
    if (!committed)
      throw new ConflictException('The statement expired during posting.');
    return { committed, receipt: await this.receipt(committed, trx) };
  }

  /** Returns the exact row-to-transaction mapping in statement order on first post and replay. */
  private async receipt(
    draft: BankStatementImport,
    trx: Knex.Transaction,
  ): Promise<BankStatementReceiptDto> {
    const rows = await this.rows()
      .query(trx)
      .select('id', 'transactionId')
      .where({ importId: draft.id })
      .whereNotNull('transactionId')
      .orderBy('rowIndex');
    const { postedCount, skippedCount, totalDeposits, totalWithdrawals } =
      draft.posting;
    return {
      id: draft.id,
      accountId: draft.accountId,
      revision: draft.revision,
      status: Status.Posted,
      batch: draft.batch,
      postedAt: draft.postedAt,
      postedCount,
      skippedCount,
      totalDeposits,
      totalWithdrawals,
      transactions: rows.map(
        /** Only identifiers are needed to link a reviewed row to the bank feed. */
        (row) => ({ rowId: row.id, transactionId: row.transactionId }),
      ),
    };
  }

  /** Shares the standard import event with spreadsheets and keeps cleanup failures separate from posting. */
  private async afterCommit(draft: BankStatementImport): Promise<void> {
    const event: IImportFileCommitedEventPayload = {
      importId: draft.batch,
      params: { accountId: draft.accountId, batch: draft.batch },
      meta: {
        resource: UncategorizedBankTransaction.name,
        createdCount: draft.posting.postedCount,
        skippedCount: draft.posting.skippedCount,
        totalCount: draft.rowCount,
        errorsCount: 0,
        errors: [],
        unmappedColumns: [],
        unmappedColumnsCount: 0,
      },
    };
    const [notification, cleanup] = await Promise.allSettled([
      this.events.emitAsync(events.import.onImportCommitted, event),
      this.drafts.releaseOrQueue(draft),
    ]);
    if (notification.status === 'rejected')
      this.logger.warn('Statement import notification failed after posting.');
    if (cleanup.status === 'rejected')
      this.logger.warn('Statement storage cleanup deferred until expiration.');
  }
}
