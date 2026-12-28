import { Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { BudgetType } from '@/modules/EE/Budgets/types/Budgets.types';
import type { IFinancialReportMeta } from '@/modules/FinancialStatements/types/Report.types';
import { BalanceSheetInjectable } from '@/modules/FinancialStatements/modules/BalanceSheet/BalanceSheetInjectable';
import { ProfitLossSheetService } from '@/modules/FinancialStatements/modules/ProfitLossSheet/ProfitLossSheetService';
import type {
  IBudgetVsActualActualNode,
  IBudgetVsActualQuery,
  IBudgetVsActualSourceStatement,
} from './BudgetVsActual.types';

@Injectable()
export class BudgetVsActualActualStatement {
  constructor(
    private readonly balanceSheet: BalanceSheetInjectable,
    private readonly profitLoss: ProfitLossSheetService,
  ) {}

  /**
   * Loads the full source statement and its activity when requested.
   */
  public getStatement = async (
    budgetType: BudgetType,
    query: IBudgetVsActualQuery,
    meta: IFinancialReportMeta,
  ): Promise<IBudgetVsActualSourceStatement> => {
    const filter = this.getStatementFilter(query);
    const { rows, ledger } = await this.buildStatement(
      budgetType,
      filter,
      meta,
    );

    return {
      rows,
      transactionAccountIds: query.noneTransactions
        ? new Set(ledger.getAccountsIds())
        : undefined,
    };
  };

  /**
   * Uses the statement builder that matches the selected budget type.
   */
  private buildStatement = async (
    budgetType: BudgetType,
    filter: ReturnType<BudgetVsActualActualStatement['getStatementFilter']>,
    meta: IFinancialReportMeta,
  ) => {
    if (budgetType === BudgetType.BalanceSheet) {
      const sheetQuery = await this.balanceSheet.resolveQuery(filter);
      const { rows, ledger } = await this.balanceSheet.buildStatement(
        sheetQuery,
        meta,
      );
      // The Balance Sheet type declares totals, but its period nodes carry a nested total.
      return { rows: rows as unknown as IBudgetVsActualActualNode[], ledger };
    }

    const sheetQuery = await this.profitLoss.resolveQuery(filter);
    return this.profitLoss.buildStatement(sheetQuery, meta);
  };

  /**
   * Sets the source periods and branch scope before comparison filtering.
   */
  private getStatementFilter = (query: IBudgetVsActualQuery) => ({
    fromDate: moment(query.fromDate).format('YYYY-MM-DD'),
    toDate: moment(query.toDate).format('YYYY-MM-DD'),
    displayColumnsType: 'date_periods' as const,
    displayColumnsBy: query.displayColumnsBy,
    basis: query.basis,
    branchesIds: query.branchesIds,
    numberFormat: query.numberFormat,
  });
}
