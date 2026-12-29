import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { BankStatementOCRImportService } from './BankStatementOCRImport.service';
import { validateStatement } from './BankStatementValidation';
import type { PostBankStatementDto } from './dtos/PostBankStatement.dto';
import type { BankStatementImport } from './models/BankStatementImport';
import { BankStatementImportRow } from './models/BankStatementImportRow';

@Injectable()
export class BankStatementReviewService {
  /** Shares the same checks between the editable preview and the final posting transaction. */
  constructor(
    private readonly statements: BankStatementOCRImportService,
    @Inject(BankStatementImportRow.name)
    private readonly rows: TenantModelProxy<typeof BankStatementImportRow>,
    @Inject(UncategorizedBankTransaction.name)
    private readonly feed: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /** Rechecks the latest feed after taking the account lock when posting a reviewed statement. */
  async evaluate(
    draft: BankStatementImport,
    trx: Knex.Transaction,
    post?: PostBankStatementDto,
  ) {
    const account = await this.statements.requireBankAccount(
      draft.accountId,
      trx,
      Boolean(post),
    );
    const rows = await this.rows()
      .query(trx)
      .where({ importId: draft.id })
      .orderBy('rowIndex');
    const dates = new Set<string>();
    for (const row of rows) {
      if (row.date) dates.add(row.date);
    }
    const existing = dates.size
      ? await this.feed()
          .query(trx)
          .select('date', 'amount', 'referenceNo', 'description')
          .where({ accountId: account.id })
          .whereIn('date', [...dates])
      : [];
    const currencyCode = account.currencyCode?.trim().toUpperCase();
    const review = validateStatement(
      draft,
      rows,
      currencyCode,
      existing,
      post?.confirmedDuplicateRowIds,
    );
    return { currencyCode, rows, review };
  }
}
