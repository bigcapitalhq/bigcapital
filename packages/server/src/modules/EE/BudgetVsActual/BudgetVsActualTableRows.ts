import * as A from 'fp-ts/Array';
import * as O from 'fp-ts/Option';
import { pipe } from 'fp-ts/function';
import { I18nService } from 'nestjs-i18n';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import {
  IColumnMapperMeta,
  ITableRow,
} from '@/modules/FinancialStatements/types/Table.types';
import {
  statementNodeRowMapper,
  tableRowMapper,
} from '@/modules/FinancialStatements/utils/Table.utils';
import { BUDGET_VS_ACTUAL_ROW_TYPE } from './constants';
import {
  IBudgetVsActualAccountRow,
  IBudgetVsActualReportData,
  IBudgetVsActualStatementRow,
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

    protected mapStatementRows: (
      nodes: IBudgetVsActualStatementRow[],
      mapNode: (row: IBudgetVsActualStatementRow) => ITableRow,
    ) => ITableRow[];

    /**
     * Builds cell accessors in the same order as the displayed leaf columns.
     */
    private getRowAccessors = (
      field: 'accountAccessor' | 'totalAccessor',
    ): IColumnMapperMeta[] =>
      pipe(
        this.getTableColumnGroups(),
        A.chain(({ leaves }) => leaves),
        A.prepend(this.getAccountColumnLeaf()),
        A.map((leaf) => ({ key: leaf.key, accessor: leaf[field] })),
      );

    /**
     * Maps a statement label and its formatted values to table cells.
     */
    private statementNodeTableRowMapper =
      (accessors: IColumnMapperMeta[]) =>
      ({
        id,
        name,
        nodeType,
        cells,
        total,
      }: IBudgetVsActualStatementRow): ITableRow =>
        statementNodeRowMapper(
          { id, accountName: name, cells, total },
          accessors,
          nodeType,
        );

    /**
     * Maps the statement tree to table rows with closing subtotals.
     */
    private statementNodesToTableRows = (
      rows: IBudgetVsActualStatementRow[],
    ): ITableRow[] =>
      this.mapStatementRows(
        rows,
        this.statementNodeTableRowMapper(
          this.getRowAccessors('accountAccessor'),
        ),
      );

    /**
     * Maps a mixed budget's account row to cells and a stable row ID.
     */
    private accountTableRowMapper =
      (accessors: IColumnMapperMeta[]) =>
      (account: IBudgetVsActualAccountRow): ITableRow =>
        tableRowMapper(account, accessors, {
          id: `account:${account.accountId}`,
          rowTypes: [BUDGET_VS_ACTUAL_ROW_TYPE.ACCOUNT],
        });

    /**
     * Builds the grand Total row displayed for mixed budgets.
     */
    private totalTableRow = (): ITableRow =>
      tableRowMapper(this.data.totals, this.getRowAccessors('totalAccessor'), {
        id: 'TOTAL',
        rowTypes: [BUDGET_VS_ACTUAL_ROW_TYPE.TOTAL],
      });

    /**
     * Builds the flat account list and appends the grand Total row.
     */
    private mixedBudgetTableRows = (): ITableRow[] =>
      pipe(
        this.data.accounts,
        A.map(
          this.accountTableRowMapper(this.getRowAccessors('accountAccessor')),
        ),
        A.append(this.totalTableRow()),
      );

    /**
     * Selects the grouped or mixed-budget layout for the table and exports.
     */
    public tableData = (): ITableRow[] =>
      pipe(
        this.data.rows,
        O.fromNullable,
        O.match(this.mixedBudgetTableRows, this.statementNodesToTableRows),
      );
  };
