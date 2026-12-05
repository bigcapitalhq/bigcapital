import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { bignumber } from 'mathjs';
import * as moment from 'moment';
import { raw } from 'objection';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import { ACCOUNT_ROOT_TYPE, ACCOUNT_TYPES } from '@/constants/accounts';
import { Account } from '../Accounts/models/Account.model';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { AccountingBasisService } from '../FinancialStatements/common/AccountingBasisService';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { DashboardCacheService } from './DashboardCache.service';
import type { DashboardDateRangeQueryDto } from './dtos/DashboardDateRangeQuery.dto';
import { DashboardComparison } from './dtos/DashboardNetProfitQuery.dto';
import type { DashboardNetProfitQueryDto } from './dtos/DashboardNetProfitQuery.dto';
import type { DashboardNetProfitResponseDto } from './dtos/DashboardNetProfitResponse.dto';

const profitAndLossAccountTypes = ACCOUNT_TYPES.filter(
  ({ rootType }) =>
    rootType === ACCOUNT_ROOT_TYPE.INCOME ||
    rootType === ACCOUNT_ROOT_TYPE.EXPENSE,
).map(({ key }) => key);

const comparisonUnits = {
  [DashboardComparison.PreviousPeriod]: 'day',
  [DashboardComparison.PreviousWeek]: 'week',
  [DashboardComparison.PreviousMonth]: 'month',
  [DashboardComparison.PreviousYear]: 'year',
} as const;

interface MonthlyProfitRow {
  month: string;
  currentAmount: string | number;
  previousAmount: string | number;
}

@Injectable()
export class DashboardNetProfitService {
  constructor(
    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
    @Inject(AccountTransaction.name)
    private readonly transactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,
    private readonly accountingBasisService: AccountingBasisService,
    private readonly tenancyContext: TenancyContext,
    private readonly cache: DashboardCacheService,
  ) {}

  async getNetProfit(
    query: DashboardNetProfitQueryDto,
  ): Promise<DashboardNetProfitResponseDto> {
    const {
      fromDate,
      toDate,
      comparison = DashboardComparison.PreviousPeriod,
    } = query;
    if (fromDate > toDate) {
      throw new BadRequestException(
        'Start date must be on or before end date.',
      );
    }

    return this.cache.remember(
      `net-profit:${fromDate}:${toDate}:${comparison}`,
      () => this.calculateNetProfit(query, comparison),
    );
  }

  private async calculateNetProfit(
    query: DashboardDateRangeQueryDto,
    comparison: DashboardComparison,
  ): Promise<DashboardNetProfitResponseDto> {
    const start = moment.utc(query.fromDate);
    const end = moment.utc(query.toDate);
    const offset =
      comparison === DashboardComparison.PreviousPeriod
        ? end.diff(start, 'days') + 1
        : 1;
    const unit = comparisonUnits[comparison];
    const previousRange = {
      fromDate: start.clone().subtract(offset, unit).format('YYYY-MM-DD'),
      toDate: end.clone().subtract(offset, unit).format('YYYY-MM-DD'),
    };

    const [rows, metadata] = await Promise.all([
      this.accountingBasisService
        .getOrganizationBasis()
        .then((basis) => this.getMonthlyTotals(query, previousRange, basis)),
      this.tenancyContext.getTenantMetadata(),
    ]);
    const firstMonth = start.startOf('month').format('YYYY-MM-DD');
    let current = bignumber(0);
    let previous = bignumber(0);
    const history: DashboardNetProfitResponseDto['history'] = [];
    for (const row of rows) {
      current = current.plus(row.currentAmount);
      previous = previous.plus(row.previousAmount);
      if (row.month >= firstMonth && row.month <= query.toDate) {
        history.push({ date: row.month, amount: Number(row.currentAmount) });
      }
    }

    return {
      current: current.toNumber(),
      previous: previous.toNumber(),
      currencyCode: metadata.baseCurrency,
      comparisonFromDate: previousRange.fromDate,
      comparisonToDate: previousRange.toDate,
      history,
    };
  }

  private getMonthlyTotals(
    current: DashboardDateRangeQueryDto,
    previous: DashboardDateRangeQueryDto,
    basis: AccountingBasis,
  ) {
    const accounts = this.accountModel()
      .query()
      .whereIn('accountType', profitAndLossAccountTypes)
      .select('id');
    const profit = raw('COALESCE(??, 0) - COALESCE(??, 0)', 'credit', 'debit');

    return this.transactionModel()
      .query()
      .whereIn('accountId', accounts)
      .modify('filterByBasis', basis)
      .where((query) =>
        query
          .whereBetween('date', [current.fromDate, current.toDate])
          .orWhereBetween('date', [previous.fromDate, previous.toDate]),
      )
      .select(
        raw('DATE_FORMAT(??, ?)', 'date', '%Y-%m-01').as('month'),
        raw(
          'SUM(CASE WHEN ?? BETWEEN ? AND ? THEN ? ELSE 0 END)',
          'date',
          current.fromDate,
          current.toDate,
          profit,
        ).as('currentAmount'),
        raw(
          'SUM(CASE WHEN ?? BETWEEN ? AND ? THEN ? ELSE 0 END)',
          'date',
          previous.fromDate,
          previous.toDate,
          profit,
        ).as('previousAmount'),
      )
      .groupBy('month')
      .orderBy('month')
      .toKnexQuery<MonthlyProfitRow>();
  }
}
