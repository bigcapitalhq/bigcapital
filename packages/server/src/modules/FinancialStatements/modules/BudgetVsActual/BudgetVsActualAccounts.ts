import * as A from 'fp-ts/Array';
import { ModelObject } from 'objection';
import { Account } from '@/modules/Accounts/models/Account.model';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '../../common/FinancialSheet';
import {
  IBudgetVsActualAccountRow,
  IBudgetVsActualCell,
  IBudgetVsActualPeriod,
} from './BudgetVsActual.types';
import type { BudgetVsActualRepository } from './BudgetVsActualRepository';

/**
 * Budget vs actual accounts.
 *
 * Builds the report account rows out of the indexed budget and actual
 * amounts.
 */
export const BudgetVsActualAccounts = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class extends Base {
    public repository: BudgetVsActualRepository;

    protected getCell: (budget: number, actual: number) => IBudgetVsActualCell;

    protected getAccountPeriodAmount: (
      amounts: Map<string, number>,
      accountId: number,
      period: IBudgetVsActualPeriod,
    ) => number;

    protected getTotalOfCells: (
      cells: IBudgetVsActualCell[],
    ) => IBudgetVsActualCell;

    /**
     * Retrieves the account report row.
     * @param {ModelObject<Account>} account - The account.
     * @param {IBudgetVsActualPeriod[]} periods - The report periods.
     * @param {Map<string, number>} budgetAmounts - The budgeted amounts.
     * @param {Map<string, number>} actualAmounts - The actual amounts.
     * @returns {IBudgetVsActualAccountRow}
     */
    public getAccountRow = (
      account: ModelObject<Account>,
      periods: IBudgetVsActualPeriod[],
      budgetAmounts: Map<string, number>,
      actualAmounts: Map<string, number>,
    ): IBudgetVsActualAccountRow => {
      const cells = A.mapWithIndex(
        (_index: number, period: IBudgetVsActualPeriod) => {
          const budget = this.getAccountPeriodAmount(
            budgetAmounts,
            account.id,
            period,
          );
          const actual = this.getAccountPeriodAmount(
            actualAmounts,
            account.id,
            period,
          );
          return this.getCell(budget, actual);
        },
      )(periods);

      return {
        accountId: account.id,
        accountCode: account.code,
        accountName: account.name,
        accountType: account.accountType,
        cells,
        total: this.getTotalOfCells(cells),
      };
    };

    /**
     * Retrieves the report account rows.
     * @param {IBudgetVsActualPeriod[]} periods - The report periods.
     * @param {Map<string, number>} budgetAmounts - The budgeted amounts.
     * @param {Map<string, number>} actualAmounts - The actual amounts.
     * @returns {IBudgetVsActualAccountRow[]}
     */
    public getAccountsRows = (
      periods: IBudgetVsActualPeriod[],
      budgetAmounts: Map<string, number>,
      actualAmounts: Map<string, number>,
    ): IBudgetVsActualAccountRow[] => {
      return A.map((account: ModelObject<Account>) =>
        this.getAccountRow(account, periods, budgetAmounts, actualAmounts),
      )(this.repository.accounts);
    };
  };
