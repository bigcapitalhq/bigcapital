import * as moment from 'moment';
import { sumBy } from 'lodash';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '../../common/FinancialSheet';
import { IBudgetVsActualPeriod } from './BudgetVsActual.types';
import type { BudgetVsActualRepository } from './BudgetVsActualRepository';
import { getMonthsKeys } from './utils';

/**
 * Budget vs actual amounts.
 *
 * Indexes the budget entries and the actual account transactions by account
 * and month, and resolves the amount of the given date period.
 */
export const BudgetVsActualAmounts = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class extends Base {
    public repository: BudgetVsActualRepository;

    /**
     * Retrieves the budgeted amounts indexed by account id and month.
     * @returns {Map<string, number>}
     */
    public getBudgetAmountsByAccountPeriod = (): Map<string, number> => {
      const amounts = new Map<string, number>();

      this.repository.budgetEntries.forEach((entry) => {
        const key = `${entry.accountId}:${moment(entry.date).format('YYYY-MM')}`;
        amounts.set(key, (amounts.get(key) ?? 0) + Number(entry.amount));
      });
      return amounts;
    };

    /**
     * Retrieves the actual amounts indexed by account id and month.
     * @returns {Map<string, number>}
     */
    public getActualAmountsByAccountPeriod = (): Map<string, number> => {
      const amounts = new Map<string, number>();

      this.repository.actualTransactions.forEach((transaction) => {
        const account =
          transaction.account ??
          this.repository.accounts.find(
            (account) => account.id === transaction.accountId,
          );
        const credit = Number(transaction.credit) || 0;
        const debit = Number(transaction.debit) || 0;
        const amount =
          account?.accountNormal === 'credit' ? credit - debit : debit - credit;

        const key = `${transaction.accountId}:${moment(transaction.date).format(
          'YYYY-MM',
        )}`;
        amounts.set(key, (amounts.get(key) ?? 0) + amount);
      });
      return amounts;
    };

    /**
     * Retrieves the amount of the given account and date period.
     * @param {Map<string, number>} amounts - The indexed amounts.
     * @param {number} accountId - The account id.
     * @param {IBudgetVsActualPeriod} period - The report period.
     * @returns {number}
     */
    public getAccountPeriodAmount = (
      amounts: Map<string, number>,
      accountId: number,
      period: IBudgetVsActualPeriod,
    ): number => {
      const monthsKeys = getMonthsKeys(period.fromDate, period.toDate);

      return sumBy(
        monthsKeys,
        (monthKey) => amounts.get(`${accountId}:${monthKey}`) ?? 0,
      );
    };
  };
