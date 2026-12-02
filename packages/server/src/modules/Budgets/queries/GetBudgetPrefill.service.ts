import { Inject, Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { raw } from 'objection';
import { AccountNormal } from '@/modules/Accounts/Accounts.types';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { ServiceError } from '@/modules/Items/ServiceError';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { GetBudgetPrefillQueryDto } from '../dtos/GetBudgetPrefillQuery.dto';
import type {
  BudgetPrefillEntryResponseDto,
  BudgetPrefillResponseDto,
} from '../dtos/BudgetResponse.dto';
import {
  BUDGET_ACCOUNT_ROOT_TYPES,
  ERRORS,
  type BudgetType,
} from '../types/Budgets.types';

const TRANSACTION_MONTH_SQL = "DATE_FORMAT(date, '%Y-%m')";

interface MonthlyActualRow {
  readonly accountId: number | string;
  readonly month: string;
  readonly credit: number | string | null;
  readonly debit: number | string | null;
}

interface PrefillDateRange {
  readonly fromDate: string;
  readonly toDate: string;
}

interface PrefillPeriods {
  readonly sourceYear: number;
  readonly yearOffset: number;
  readonly sourcePeriod: PrefillDateRange;
  readonly targetPeriod: PrefillDateRange;
}

@Injectable()
export class GetBudgetPrefill {
  constructor(
    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
  ) {}

  /** Retrieves prior-year actual amounts aligned to the target budget months. */
  public getBudgetPrefill = async (
    query: GetBudgetPrefillQueryDto,
  ): Promise<BudgetPrefillResponseDto> => {
    const { sourceYear, yearOffset, sourcePeriod, targetPeriod } =
      resolvePrefillPeriods(query);
    const actuals = await this.loadMonthlyActuals(sourcePeriod, query.basis);
    const accountsById = await this.loadEligibleAccounts(
      actuals,
      query.budgetType,
    );

    return {
      sourceYear,
      ...targetPeriod,
      entries: buildPrefillEntries(actuals, accountsById, yearOffset),
    };
  };

  private loadMonthlyActuals(
    { fromDate, toDate }: PrefillDateRange,
    basis?: AccountingBasis,
  ): PromiseLike<MonthlyActualRow[]> {
    return this.accountTransactionModel()
      .query()
      .modify('filterByBasis', basis)
      .select('accountId')
      .select(raw(`${TRANSACTION_MONTH_SQL} AS month`))
      .sum('credit AS credit')
      .sum('debit AS debit')
      .where('date', '>=', fromDate)
      .where('date', '<=', toDate)
      .groupBy('accountId')
      .groupByRaw(TRANSACTION_MONTH_SQL)
      .castTo<MonthlyActualRow[]>();
  }

  private async loadEligibleAccounts(
    actuals: readonly MonthlyActualRow[],
    budgetType?: BudgetType,
  ): Promise<ReadonlyMap<number, Account>> {
    if (actuals.length === 0) {
      return new Map();
    }

    const accountIds = [
      ...new Set(actuals.map(({ accountId }) => Number(accountId))),
    ];
    const accounts = await this.accountModel()
      .query()
      .whereIn('id', accountIds);
    const allowedRootTypes = budgetType
      ? BUDGET_ACCOUNT_ROOT_TYPES[budgetType]
      : undefined;

    return new Map(
      accounts
        .filter(
          (account) =>
            !allowedRootTypes ||
            allowedRootTypes.includes(account.accountRootType),
        )
        .map((account) => [account.id, account]),
    );
  }
}

function resolvePrefillPeriods({
  fromDate,
  toDate,
  sourceYear: requestedSourceYear,
}: GetBudgetPrefillQueryDto): PrefillPeriods {
  const targetFromDate = moment(fromDate).startOf('month');
  const targetToDate = moment(toDate).endOf('month');

  if (targetToDate.isBefore(targetFromDate, 'month')) {
    throw new ServiceError(ERRORS.BUDGET_INVALID_DATE_RANGE);
  }

  const targetStartYear = targetFromDate.year();
  const sourceYear = requestedSourceYear ?? targetStartYear - 1;
  const yearOffset = targetStartYear - sourceYear;

  if (yearOffset < 1) {
    throw new ServiceError(ERRORS.BUDGET_PREFILL_INVALID_SOURCE_YEAR);
  }

  // Shift both boundaries by the same offset for budgets spanning calendar years.
  const sourceFromDate = targetFromDate
    .clone()
    .subtract(yearOffset, 'years')
    .startOf('month');
  const sourceToDate = targetToDate
    .clone()
    .subtract(yearOffset, 'years')
    .endOf('month');

  return {
    sourceYear,
    yearOffset,
    sourcePeriod: {
      fromDate: sourceFromDate.format('YYYY-MM-DD'),
      toDate: sourceToDate.format('YYYY-MM-DD'),
    },
    targetPeriod: {
      fromDate: targetFromDate.format('YYYY-MM-DD'),
      toDate: targetToDate.format('YYYY-MM-DD'),
    },
  };
}

function buildPrefillEntries(
  actuals: readonly MonthlyActualRow[],
  accountsById: ReadonlyMap<number, Pick<Account, 'accountNormal'>>,
  yearOffset: number,
): BudgetPrefillEntryResponseDto[] {
  const entriesByAccountMonth = new Map<
    string,
    BudgetPrefillEntryResponseDto
  >();

  for (const row of actuals) {
    const accountId = Number(row.accountId);
    const account = accountsById.get(accountId);
    if (!account) {
      continue;
    }

    const credit = Number(row.credit) || 0;
    const debit = Number(row.debit) || 0;
    const amount =
      account.accountNormal === AccountNormal.CREDIT
        ? credit - debit
        : debit - credit;

    // Budget entries only accept positive amounts.
    if (amount <= 0) {
      continue;
    }

    const targetMonth = moment(row.month, 'YYYY-MM')
      .add(yearOffset, 'years')
      .format('YYYY-MM');
    const date = `${targetMonth}-01`;
    const key = `${accountId}:${targetMonth}`;
    const previousAmount = entriesByAccountMonth.get(key)?.amount ?? 0;

    entriesByAccountMonth.set(key, {
      accountId,
      date,
      amount: previousAmount + amount,
    });
  }

  return Array.from(entriesByAccountMonth.values(), (entry) => ({
    ...entry,
    amount: Number(entry.amount.toFixed(3)),
  })).sort((left, right) =>
    left.date === right.date
      ? left.accountId - right.accountId
      : left.date.localeCompare(right.date),
  );
}
