import { flow } from 'fp-ts/function';
import { I18nService } from 'nestjs-i18n';
import type { BudgetType } from '@/modules/EE/Budgets/types/Budgets.types';
import { FinancialTable } from '@/modules/FinancialStatements/common/FinancialTable';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import { FinancialSheetStructure } from '@/modules/FinancialStatements/common/FinancialSheetStructure';
import { ITableColumn } from '@/modules/FinancialStatements/types/Table.types';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import { BudgetVsActualTableBase } from './BudgetVsActualTableBase';
import {
  BudgetVsActualTableColumns,
  IBudgetVsActualTableColumnGroup,
} from './BudgetVsActualTableColumns';
import { BudgetVsActualTableRows } from './BudgetVsActualTableRows';
import {
  IBudgetVsActualQuery,
  IBudgetVsActualReportData,
} from './BudgetVsActual.types';

export class BudgetVsActualTable extends BudgetVsActualTableBase(
  flow(
    FinancialTable,
    FinancialSheetStructure,
    BudgetVsActualTableColumns,
    BudgetVsActualTableRows,
  )(FinancialSheet),
) {
  /**
   * Constructor method.
   * @param {IBudgetVsActualReportData} data - The report data.
   * @param {IBudgetVsActualQuery} query - The report query.
   * @param {I18nService} i18n - The i18n service.
   */
  constructor(
    data: IBudgetVsActualReportData,
    query: IBudgetVsActualQuery,
    i18n: I18nService,
    budgetType?: BudgetType | null,
  ) {
    super();

    this.data = data;
    this.query = new BudgetVsActualQuery(query);
    this.i18n = i18n;
    this.budgetType = budgetType;
  }

  /**
   * Retrieves the report table columns.
   *
   * Each period is a parent column and the budget, actual, difference and
   * difference percentage are its sub-columns. The same applies to the report
   * total column group.
   * @returns {ITableColumn[]}
   */
  public tableColumns = (): ITableColumn[] => {
    const accountLeaf = this.getAccountColumnLeaf();
    const columnGroups = this.getTableColumnGroups();

    const columns: ITableColumn[] = [
      { key: accountLeaf.key, label: accountLeaf.label },
      ...columnGroups.map((group: IBudgetVsActualTableColumnGroup) => ({
        key: group.key,
        label: group.label,
        children: group.leaves.map((leaf) => ({
          key: leaf.key,
          label: leaf.label,
        })),
      })),
    ];
    return this.tableColumnsCellIndexing(columns);
  };
}
