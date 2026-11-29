import * as A from 'fp-ts/Array';
import { I18nService } from 'nestjs-i18n';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '../../common/FinancialSheet';
import { IColumnMapperMeta, ITableRow } from '../../types/Table.types';
import { tableRowMapper } from '../../utils/Table.utils';
import { BUDGET_VS_ACTUAL_ROW_TYPE } from './constants';
import {
  IBudgetVsActualAccountRow,
  IBudgetVsActualReportData,
} from './BudgetVsActual.types';
import {
  IBudgetVsActualTableColumnGroup,
  IBudgetVsActualTableColumnLeaf,
} from './BudgetVsActualTableColumns';

/**
 * Budget vs actual table rows.
 *
 * Builds the account and total table rows from the same column leaf
 * descriptors used by the columns builder, so the row cells order always
 * matches the table columns order.
 */
export const BudgetVsActualTableRows = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class extends Base {
    public data: IBudgetVsActualReportData;
    public i18n: I18nService;

    public getTableColumnGroups: () => IBudgetVsActualTableColumnGroup[];
    public getAccountColumnLeaf: () => IBudgetVsActualTableColumnLeaf;

    /**
     * Retrieves the account row columns accessors.
     * @returns {IColumnMapperMeta[]}
     */
    private getAccountRowAccessors = (): IColumnMapperMeta[] => {
      const accountLeaf = this.getAccountColumnLeaf();
      const groupAccessors = A.flatten(
        A.map((group: IBudgetVsActualTableColumnGroup) =>
          A.map(
            (leaf: IBudgetVsActualTableColumnLeaf): IColumnMapperMeta => ({
              key: leaf.key,
              accessor: leaf.accountAccessor,
            }),
          )(group.leaves),
        )(this.getTableColumnGroups()),
      );

      return [
        { key: accountLeaf.key, accessor: accountLeaf.accountAccessor },
        ...groupAccessors,
      ];
    };

    /**
     * Retrieves the total row columns accessors.
     * @returns {IColumnMapperMeta[]}
     */
    private getTotalRowAccessors = (): IColumnMapperMeta[] => {
      const accountLeaf = this.getAccountColumnLeaf();
      const groupAccessors = A.flatten(
        A.map((group: IBudgetVsActualTableColumnGroup) =>
          A.map(
            (leaf: IBudgetVsActualTableColumnLeaf): IColumnMapperMeta => ({
              key: leaf.key,
              accessor: leaf.totalAccessor,
            }),
          )(group.leaves),
        )(this.getTableColumnGroups()),
      );

      return [
        { key: accountLeaf.key, accessor: accountLeaf.totalAccessor },
        ...groupAccessors,
      ];
    };

    /**
     * Retrieves the table data rows.
     * @returns {ITableRow[]}
     */
    public tableData = (): ITableRow[] => {
      const accountRows = A.map((account: IBudgetVsActualAccountRow) =>
        tableRowMapper(account, this.getAccountRowAccessors(), {
          rowTypes: [BUDGET_VS_ACTUAL_ROW_TYPE.ACCOUNT],
        }),
      )(this.data.accounts);

      const totalRow = tableRowMapper(
        this.data.totals,
        this.getTotalRowAccessors(),
        {
          rowTypes: [BUDGET_VS_ACTUAL_ROW_TYPE.TOTAL],
        },
      );

      return [...accountRows, totalRow];
    };
  };
