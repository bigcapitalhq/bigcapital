import { Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { AccountNormal } from '@/modules/Accounts/Accounts.types';
import { ServiceError } from '@/modules/Items/ServiceError';
import type { GetBudgetPrefillQueryDto } from '../dtos/GetBudgetPrefillQuery.dto';
import type {
  BudgetPrefillEntryResponseDto,
  BudgetPrefillResponseDto,
} from '../dtos/BudgetResponse.dto';
import {
  BudgetPrefillRepository,
  type MonthlyBudgetActual,
} from '../repositories/BudgetPrefill.repository';
import { ERRORS } from '../types/Budgets.types';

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
  constructor(private readonly repository: BudgetPrefillRepository) {}

  /**
   * Loads ledger totals for the selected source period and converts them into
   * entries for the matching target budget months. Returns the entries with
   * the resolved source year and the target dates expanded to whole months.
   */
  public getBudgetPrefill = async (
    query: GetBudgetPrefillQueryDto,
  ): Promise<BudgetPrefillResponseDto> => {
    const { sourceYear, yearOffset, sourcePeriod, targetPeriod } =
      resolvePrefillPeriods(query);
    const actuals = await this.repository.getMonthlyActuals({
      ...sourcePeriod,
      basis: query.basis,
      budgetType: query.budgetType,
    });

    return {
      sourceYear,
      ...targetPeriod,
      entries: buildPrefillEntries(actuals, yearOffset),
    };
  };
}

/**
 * Expands the target dates to whole months and shifts both boundaries by the
 * same year offset, including for budgets that span calendar years. Defaults
 * to the year before the budget starts when no source year is selected.
 *
 * @throws {ServiceError} If the target end month precedes its start month or
 * the source year is later than the target start year.
 */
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

  if (yearOffset < 0) {
    throw new ServiceError(ERRORS.BUDGET_PREFILL_INVALID_SOURCE_YEAR);
  }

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

/**
 * Nets debits and credits according to each account's normal balance side
 * and omits zero totals. Dates the entries on the first day of the matching
 * target month and rounds amounts to three decimal places for storage.
 * Returns entries ordered by date and account ID.
 */
function buildPrefillEntries(
  actuals: readonly MonthlyBudgetActual[],
  yearOffset: number,
): BudgetPrefillEntryResponseDto[] {
  return actuals
    .flatMap(({ accountId, accountNormal, month, credit, debit }) => {
      const amount =
        accountNormal === AccountNormal.CREDIT
          ? credit - debit
          : debit - credit;

      if (amount === 0) {
        return [];
      }

      const date = moment(month, 'YYYY-MM')
        .add(yearOffset, 'years')
        .format('YYYY-MM-DD');
      return [{ accountId, date, amount: Number(amount.toFixed(3)) }];
    })
    .sort((left, right) =>
      left.date === right.date
        ? left.accountId - right.accountId
        : left.date.localeCompare(right.date),
    );
}
