import * as A from 'fp-ts/Array';
import * as moment from 'moment';
import { sumBy } from 'lodash';
import type { ModelObject } from 'objection';
import { GConstructor } from '@/common/types/Constructor';
import type { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import {
  IBudgetVsActualAccountAmounts,
  IBudgetVsActualActualNode,
  IBudgetVsActualPeriod,
} from './BudgetVsActual.types';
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
        const key = `${transaction.accountId}:${moment(transaction.date).format(
          'YYYY-MM',
        )}`;
        amounts.set(
          key,
          (amounts.get(key) ?? 0) +
            this.getActualTransactionAmount(transaction),
        );
      });
      return amounts;
    };

    /**
     * Indexes the opening balances of legacy Balance Sheet accounts.
     */
    public getActualOpeningBalances = (): Map<number, number> =>
      new Map(
        this.repository.actualOpeningTransactions.map((transaction) => [
          transaction.accountId,
          this.getActualTransactionAmount(transaction),
        ]),
      );

    private getActualTransactionAmount = (
      transaction: ModelObject<AccountTransaction>,
    ): number => {
      const account =
        transaction.account ??
        this.repository.accounts.find(
          (account) => account.id === transaction.accountId,
        );
      const credit = Number(transaction.credit) || 0;
      const debit = Number(transaction.debit) || 0;
      return account?.accountNormal === 'credit'
        ? credit - debit
        : debit - credit;
    };

    /**
     * Indexes direct account amounts from the source statement's rolled-up rows.
     */
    public getStatementAccountAmounts = (
      rows: IBudgetVsActualActualNode[],
    ): Map<number, IBudgetVsActualAccountAmounts> =>
      new Map(A.chain(this.statementAccountAmounts)(rows));

    /**
     * Separates an account's own values from the balances of its children.
     */
    private statementAccountAmounts = (
      node: IBudgetVsActualActualNode,
    ): [number, IBudgetVsActualAccountAmounts][] => {
      const children = node.children ?? [];
      const childAmounts = A.chain(this.statementAccountAmounts)(children);
      if (typeof node.id !== 'number') return childAmounts;

      const periods = A.mapWithIndex(
        (index, period: { total: { amount: number } }) =>
          period.total.amount -
          sumBy(
            children,
            (child) => child.horizontalTotals?.[index]?.total.amount ?? 0,
          ),
      )(node.horizontalTotals ?? []);

      return A.prepend<[number, IBudgetVsActualAccountAmounts]>([
        node.id,
        {
          periods,
          total:
            node.total.amount - sumBy(children, (child) => child.total.amount),
        },
      ])(childAmounts);
    };

    /**
     * Retrieves the amount of the given account and date period.
     * @param {Map<string, number>} amounts - The indexed amounts.
     * @param {number} accountId - The account id.
     * @param {Pick<IBudgetVsActualPeriod, 'fromDate' | 'toDate'>} period - The amount date range.
     * @returns {number}
     */
    public getAccountPeriodAmount = (
      amounts: Map<string, number>,
      accountId: number,
      period: Pick<IBudgetVsActualPeriod, 'fromDate' | 'toDate'>,
    ): number => {
      const monthsKeys = getMonthsKeys(period.fromDate, period.toDate);

      return sumBy(
        monthsKeys,
        (monthKey) => amounts.get(`${accountId}:${monthKey}`) ?? 0,
      );
    };
  };
