import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Knex } from 'knex';
import { pick } from 'lodash';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { BankStatementDraftService } from './BankStatementDraft.service';
import type { ExtractedBankStatementRow } from './BankStatementExtraction.types';
import type {
  BankStatementRowEditDto,
  BankStatementRowEditsDto,
} from './dtos/BankStatementRowEdits.dto';
import {
  BankStatementImport,
  BankStatementImportStatus,
} from './models/BankStatementImport';
import { BankStatementImportRow } from './models/BankStatementImportRow';

const emptySource: ExtractedBankStatementRow = {
  date: null,
  description: null,
  referenceNo: null,
  deposit: null,
  withdrawal: null,
  credit: null,
  debit: null,
  amount: null,
  balance: null,
};

const correctedBy: Partial<Record<string, keyof BankStatementRowEditDto>> = {
  MISSING_DATE: 'date',
  INVALID_DATE: 'date',
  AMBIGUOUS_DATE: 'date',
  MISSING_AMOUNT: 'amount',
  INVALID_AMOUNT: 'amount',
  ZERO_AMOUNT: 'amount',
  CONFLICTING_AMOUNTS: 'amount',
  INVALID_BALANCE: 'balance',
};

@Injectable()
export class BankStatementRowsService {
  /** Uses the same tenant transaction for ownership checks, edits and revision changes. */
  constructor(
    private readonly drafts: BankStatementDraftService,
    private readonly uow: UnitOfWork,
    @Inject(BankStatementImport.name)
    private readonly imports: TenantModelProxy<typeof BankStatementImport>,
    @Inject(BankStatementImportRow.name)
    private readonly rows: TenantModelProxy<typeof BankStatementImportRow>,
  ) {}

  /** Saves one set of review decisions against the locked draft revision. */
  public save(
    accountId: number,
    importId: number,
    edits: BankStatementRowEditsDto,
  ): Promise<void> {
    return this.uow.withTransaction(
      /** Reject stale requests before applying any row changes. */
      async (trx) => {
        const draft = await this.drafts.getOwned(accountId, importId, trx);
        if (draft.status !== BankStatementImportStatus.Ready) {
          throw new ConflictException('The statement is not ready for review.');
        }
        if (draft.revision !== edits.revision) {
          throw new ConflictException(
            'The statement changed. Reload it before saving.',
          );
        }
        const rowCount = await this.applyEdits(draft, edits.rows, trx);
        await this.imports()
          .query(trx)
          .findById(draft.id)
          .patch({
            rowCount,
            revision: draft.revision + 1,
          });
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }

  /** Validates existing row IDs once and appends missing transactions in request order. */
  private async applyEdits(
    draft: BankStatementImport,
    edits: BankStatementRowEditDto[],
    trx: Knex.Transaction,
  ): Promise<number> {
    const ids = edits.flatMap(
      /** A missing ID identifies a new transaction. */
      (edit) => (edit.id === undefined ? [] : [edit.id]),
    );
    const existing = await this.rows()
      .query(trx)
      .select('id', 'issues')
      .where('importId', draft.id)
      .whereIn('id', ids)
      .forUpdate();
    if (existing.length !== ids.length) {
      throw new BadRequestException(
        'Each edited row must belong to this statement and appear once.',
      );
    }
    const issues = new Map<number, string[]>();
    for (const row of existing) issues.set(row.id, row.issues);

    let rowCount = draft.rowCount;
    for (const edit of edits) {
      const changes = pick(edit, [
        'date',
        'description',
        'referenceNo',
        'amount',
        'balance',
        'isExcluded',
      ]);
      if (!Object.keys(changes).length) {
        throw new BadRequestException('Supply at least one change per row.');
      }
      if (edit.id === undefined) {
        await this.rows()
          .query(trx)
          .insert({
            ...changes,
            importId: draft.id,
            rowIndex: rowCount++,
            issues: [],
            rawData: { ...emptySource },
          });
        continue;
      }
      const remaining = issues.get(edit.id).filter(
        /** Unrelated corrections and exclusions retain outstanding issues. */
        (issue) => {
          const field = correctedBy[issue];
          return !field || edit[field] === undefined;
        },
      );
      await this.rows()
        .query(trx)
        .where({ id: edit.id, importId: draft.id })
        .patch({ ...changes, issues: remaining });
    }
    return rowCount;
  }
}
