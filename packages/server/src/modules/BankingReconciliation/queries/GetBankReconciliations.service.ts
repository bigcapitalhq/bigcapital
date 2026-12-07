import * as moment from 'moment';
import { Inject, Injectable } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { BankReconciliation } from '../models/BankReconciliation';
import { BankReconciliationTransaction } from '../models/BankReconciliationTransaction';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { formatNumber } from '@/utils/format-number';
import { GetBankReconciliationsQueryDto } from '../dtos/GetBankReconciliationsQuery.dto';
import { BankReconciliationBeginningBalanceService } from '../commands/BankReconciliationBeginningBalance.service';
import { BankingReconciliationRepository } from './BankingReconciliationRepository';
import { BankReconciliationTransformer } from './BankReconciliation.transformer';
import {
  BANK_RECONCILIATION_SORT_COLUMNS,
  BankReconciliationSortColumn,
} from '../types/BankingReconciliation.types';

const DATE_FORMAT = 'YYYY-MM-DD';
const DEFAULT_PAGE_SIZE = 20;

@Injectable()
export class GetBankReconciliationsService {
  constructor(
    @Inject(BankReconciliation.name)
    private readonly reconciliationModel: TenantModelProxy<
      typeof BankReconciliation
    >,

    @Inject(BankReconciliationTransaction.name)
    private readonly reconciliationTransactionModel: TenantModelProxy<
      typeof BankReconciliationTransaction
    >,

    private readonly repository: BankingReconciliationRepository,
    private readonly beginningBalanceService: BankReconciliationBeginningBalanceService,
    private readonly transformer: TransformerInjectable,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Resolves the requested sort column to a whitelisted database column.
   */
  private resolveSortColumn(columnSortBy?: string): string {
    if (!columnSortBy) {
      return 'endDate';
    }
    const column =
      BANK_RECONCILIATION_SORT_COLUMNS[
        columnSortBy as BankReconciliationSortColumn
      ];

    return column ?? 'endDate';
  }

  /**
   * Retrieves the reconciliations of the given bank account.
   */
  public async getBankReconciliations(query: GetBankReconciliationsQueryDto) {
    const account = await this.repository.getAccount(query.accountId);

    // Pagination is opt-in: without page/pageSize the full list is returned.
    const isPaginated = query.page != null || query.pageSize != null;
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const pageSize = Math.max(
      1,
      Math.floor(Number(query.pageSize) || DEFAULT_PAGE_SIZE),
    );
    const sortColumn = this.resolveSortColumn(query.columnSortBy);
    const sortOrder =
      String(query.sortOrder).toLowerCase() === 'asc' ? 'asc' : 'desc';

    const reconciliationsQuery = this.reconciliationModel()
      .query()
      .where('accountId', account.id)
      .withGraphFetched('account')
      .orderBy(sortColumn, sortOrder)
      .orderBy('id', 'desc');

    const paginatedResult = isPaginated
      ? await reconciliationsQuery.pagination(page - 1, pageSize)
      : null;

    const reconciliations = paginatedResult
      ? paginatedResult.results
      : await reconciliationsQuery;

    const pagination = paginatedResult
      ? paginatedResult.pagination
      : {
          total: reconciliations.length,
          page: 1,
          pageSize: reconciliations.length || pageSize,
        };

    const reconciliationIds = reconciliations.map(
      (reconciliation) => reconciliation.id,
    );
    const counts = reconciliationIds.length
      ? await this.reconciliationTransactionModel()
          .query()
          .where('accountId', account.id)
          .whereIn('reconciliationId', reconciliationIds)
          .select('reconciliationId')
          .count('id as total')
          .groupBy('reconciliationId')
      : [];

    const countsMap = new Map(
      counts.map((row: any) => [
        Number(row.reconciliationId),
        Number(row.total ?? 0),
      ]),
    );

    const reconciliationsWithCount = reconciliations.map((reconciliation) => {
      (reconciliation as any).transactionsCount = reconciliation.isInProgress
        ? (reconciliation.draftTransactions?.length ?? 0)
        : (countsMap.get(reconciliation.id) ?? 0);
      return reconciliation;
    });

    const data = await this.transformer.transform(
      reconciliationsWithCount,
      new BankReconciliationTransformer(),
    );

    const [inProgress, latestReconciled, firstTransactionDate] =
      await Promise.all([
        this.repository.getInProgressReconciliation(account.id),
        this.repository.getLatestReconciled(account.id),
        this.repository.getFirstTransactionDate(account.id),
      ]);

    const support = await this.repository.getAccountSupport(account);

    const suggestedStartDate = latestReconciled
      ? moment(latestReconciled.endDate).add(1, 'day').format(DATE_FORMAT)
      : firstTransactionDate
        ? moment(firstTransactionDate).format(DATE_FORMAT)
        : moment().format(DATE_FORMAT);

    const beginningBalance = await this.beginningBalanceService.resolve({
      accountId: account.id,
      startDate: suggestedStartDate,
    });

    const meta = {
      accountId: account.id,
      accountName: account.name,
      currencyCode: account.currencyCode,
      accountAmount: Number(account.amount ?? 0),
      formattedAccountAmount: formatNumber(account.amount ?? 0, {
        currencyCode: account.currencyCode,
      }),
      beginningBalance,
      formattedBeginningBalance: formatNumber(beginningBalance, {
        currencyCode: account.currencyCode,
      }),
      bankBalance:
        account.bankBalance === null || account.bankBalance === undefined
          ? null
          : Number(account.bankBalance),
      formattedBankBalance:
        account.bankBalance === null || account.bankBalance === undefined
          ? ''
          : formatNumber(account.bankBalance, {
              currencyCode: account.currencyCode,
            }),
      isSupported: support.isSupported,
      unsupportedReason: support.errorCode
        ? this.i18n.t(`banking_reconciliation.${support.errorCode}`)
        : null,
      hasInProgress: Boolean(inProgress),
      inProgressId: inProgress?.id ?? null,
      lastReconciledEndDate: latestReconciled
        ? moment(latestReconciled.endDate).format(DATE_FORMAT)
        : null,
      firstTransactionDate: firstTransactionDate
        ? moment(firstTransactionDate).format(DATE_FORMAT)
        : null,
      suggestedStartDate,
      suggestedEndDate: moment().format(DATE_FORMAT),
      uncategorizedTransactionsCount:
        await this.repository.getUncategorizedTransactionsCount(account.id),
    };

    return { data, pagination, meta };
  }
}
