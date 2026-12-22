import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { bignumber, type BigNumber } from 'mathjs';
import * as moment from 'moment';
import { raw } from 'objection';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import { ACCOUNT_ROOT_TYPE, ACCOUNT_TYPES } from '@/constants/accounts';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { AccountingBasisService } from '../FinancialStatements/common/AccountingBasisService';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { DashboardCacheService } from './DashboardCache.service';
import type { DashboardDateRangeQueryDto } from './dtos/DashboardDateRangeQuery.dto';
import type { DashboardIncomeAndExpensesResponseDto } from './dtos/DashboardIncomeAndExpensesResponse.dto';

const incomeAccountTypes = new Set<string>(
  ACCOUNT_TYPES.filter(
    ({ rootType }) => rootType === ACCOUNT_ROOT_TYPE.INCOME,
  ).map(({ key }) => key),
);
const profitAndLossAccountTypes = ACCOUNT_TYPES.filter(
  ({ rootType }) =>
    rootType === ACCOUNT_ROOT_TYPE.INCOME ||
    rootType === ACCOUNT_ROOT_TYPE.EXPENSE,
).map(({ key }) => key);

interface MonthlyLedgerRow {
  month: string;
  accountType: string;
  balance: string | number;
}

interface MonthlyAmounts {
  income: BigNumber;
  expenses: BigNumber;
}

@Injectable()
export class DashboardIncomeAndExpensesService {
  constructor(
    @Inject(AccountTransaction.name)
    private readonly transactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,
    private readonly accountingBasisService: AccountingBasisService,
    private readonly tenancyContext: TenancyContext,
    private readonly cache: DashboardCacheService,
  ) {}

  async getIncomeAndExpenses(
    query: DashboardDateRangeQueryDto,
  ): Promise<DashboardIncomeAndExpensesResponseDto> {
    const { fromDate, toDate } = query;
    if (fromDate > toDate) {
      throw new BadRequestException(
        'Start date must be on or before end date.',
      );
    }

    return this.cache.remember(
      `income-and-expenses:${fromDate}:${toDate}`,
      () => this.calculateIncomeAndExpenses(query),
    );
  }

  private async calculateIncomeAndExpenses(
    query: DashboardDateRangeQueryDto,
  ): Promise<DashboardIncomeAndExpensesResponseDto> {
    const [rows, metadata] = await Promise.all([
      this.accountingBasisService
        .getOrganizationBasis()
        .then((basis) => this.getMonthlyLedger(query, basis)),
      this.tenancyContext.getTenantMetadata(),
    ]);

    const zero = bignumber(0);
    const monthly = new Map<string, MonthlyAmounts>();
    for (const { month, accountType, balance } of rows) {
      const amounts = monthly.get(month) ?? { income: zero, expenses: zero };
      if (incomeAccountTypes.has(accountType)) {
        amounts.income = amounts.income.plus(balance);
      } else {
        amounts.expenses = amounts.expenses.minus(balance);
      }
      monthly.set(month, amounts);
    }

    const end = moment.utc(query.toDate).startOf('month');
    let income = zero;
    let expenses = zero;
    const history: DashboardIncomeAndExpensesResponseDto['history'] = [];
    for (
      const month = moment.utc(query.fromDate).startOf('month');
      !month.isAfter(end);
      month.add(1, 'month')
    ) {
      const date = month.format('YYYY-MM-DD');
      const amounts = monthly.get(date);
      if (amounts) {
        income = income.plus(amounts.income);
        expenses = expenses.plus(amounts.expenses);
      }
      history.push({
        date,
        income: amounts?.income.toNumber() ?? 0,
        expenses: amounts?.expenses.toNumber() ?? 0,
      });
    }

    return {
      currencyCode: metadata.baseCurrency,
      income: income.toNumber(),
      expenses: expenses.toNumber(),
      history,
    };
  }

  private getMonthlyLedger(
    { fromDate, toDate }: DashboardDateRangeQueryDto,
    basis: AccountingBasis,
  ) {
    return this.transactionModel()
      .query()
      .joinRelated('account')
      .whereIn('account.accountType', profitAndLossAccountTypes)
      .modify('filterByBasis', basis)
      .whereBetween('accounts_transactions.date', [fromDate, toDate])
      .select(
        raw('DATE_FORMAT(??, ?)', 'accounts_transactions.date', '%Y-%m-01').as(
          'month',
        ),
        'account.accountType',
        raw('SUM(COALESCE(??, 0) - COALESCE(??, 0))', 'credit', 'debit').as(
          'balance',
        ),
      )
      .groupBy('month', 'account.accountType')
      .toKnexQuery<MonthlyLedgerRow>();
  }
}
