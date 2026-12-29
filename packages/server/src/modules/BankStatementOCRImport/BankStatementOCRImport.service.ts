import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Knex } from 'knex';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { Account } from '@/modules/Accounts/models/Account.model';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { normalizeBankStatement } from './BankStatementNormalizer';
import type { BankStatementOCRPreviewDto } from './dtos/BankStatementOCRPreview.dto';
import {
  LlamaExtractProvider,
  type ExtractionLifecycle,
} from './providers/LlamaExtract.provider';

@Injectable()
export class BankStatementOCRImportService {
  /** Resolves the tenant account and the configured document processor. */
  constructor(
    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
    private readonly provider: LlamaExtractProvider,
  ) {}

  /** Checks the destination and optionally locks it to serialize posts to the same bank account. */
  public async requireBankAccount(
    accountId: number,
    trx?: Knex.Transaction,
    lock = false,
  ): Promise<Account> {
    const query = this.accountModel().query(trx).findOne({
      id: accountId,
      accountType: ACCOUNT_TYPE.BANK,
      active: true,
    });
    if (lock) query.forUpdate();
    const account = await query;
    if (!account) throw new NotFoundException('Active bank account not found.');
    return account;
  }

  /** Returns a review preview without creating bank feed rows or saving the document. */
  public async extract(
    accountId: number,
    file: Pick<Express.Multer.File, 'buffer' | 'mimetype'>,
    signal?: AbortSignal,
    lifecycle?: ExtractionLifecycle,
  ): Promise<BankStatementOCRPreviewDto> {
    await this.requireBankAccount(accountId);
    const { statement, sources, usage } = await this.provider.extract(
      file,
      signal,
      lifecycle,
    );
    const preview = normalizeBankStatement(statement);
    return {
      ...preview,
      transactions: preview.transactions.map(
        /** Preserve row order when attaching the source page and extraction confidence. */
        (row, index) => ({ ...row, ...sources[index] }),
      ),
      usage,
    };
  }
}
