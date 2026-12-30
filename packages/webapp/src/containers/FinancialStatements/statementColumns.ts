import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import { useMemo } from 'react';
import type {
  FinancialStatementColumn,
  StatementRow,
} from './FinancialStatementTable';
import type {
  BalanceSheetColumnKey,
  ProfitLossColumnKey,
} from '@bigcapital/sdk-ts';
import { Align } from '@/constants';
import { getColumnWidth, treeToList } from '@/utils';

export interface ReportColumn {
  key: string;
  label: string;
  cellIndex?: number;
  children?: ReportColumn[];
}

export interface StatementColumn {
  key: string;
  Header?: string;
  id?: string;
  accessor?: string;
  className?: string;
  width?: number;
  sticky?: (typeof Align)[keyof typeof Align];
  align?: (typeof Align)[keyof typeof Align];
  textOverview?: boolean;
  disableSortBy?: boolean;
  money?: boolean;
  columns?: StatementColumn[];
}

type ColumnMapper = (column: ReportColumn) => StatementColumn;

/**
 * Keeps column construction in sync with the current report table.
 */
export function useStatementColumns<Row, Column>(
  table: { columns: ReportColumn[]; rows: Row[] } | undefined,
  buildColumns: (columns: ReportColumn[], rows: Row[]) => Column[],
) {
  return useMemo(
    () => buildColumns(table?.columns ?? [], table?.rows ?? []),
    [table, buildColumns],
  );
}

/**
 * Maps a server column key and label to a display header.
 */
export const statementColumnHeader = (column: ReportColumn) => ({
  key: column.key,
  Header: column.label,
});

/**
 * Connects a column to the indexed value in each report row.
 */
export const statementCellColumn = (column: ReportColumn) => ({
  ...statementColumnHeader(column),
  accessor: `cells[${column.cellIndex}].value`,
});

/**
 * Keeps the account column visible during horizontal scrolling.
 */
export const statementAccountColumn = (column: ReportColumn) => ({
  ...statementCellColumn(column),
  sticky: Align.Left,
  textOverview: true,
});

/**
 * Centers a period or total header over its child columns.
 */
export const statementColumnGroup = (
  column: ReportColumn,
  mapChild: ColumnMapper,
) => ({
  ...statementColumnHeader(column),
  columns: pipe(column.children ?? [], A.map(mapChild)),
  align: Align.Center,
  disableSortBy: true,
});

const comparisonKeys = [
  'previous_year',
  'previous_year_change',
  'previous_year_percentage',
  'previous_period',
  'previous_period_change',
  'previous_period_percentage',
] satisfies (BalanceSheetColumnKey & ProfitLossColumnKey)[];

interface FinancialColumnOptions {
  spacing: number;
  accountWidth?: number;
  percentageKeys: (BalanceSheetColumnKey | ProfitLossColumnKey)[];
}

/**
 * Creates the column mapper for Balance Sheet, Profit & Loss and Cash Flow.
 */
function financialColumns({
  spacing,
  percentageKeys,
  accountWidth,
}: FinancialColumnOptions) {
  const sortableKeys = new Set<string>([
    'name',
    'total',
    ...comparisonKeys,
    ...percentageKeys,
  ]);

  return (
    columns: ReportColumn[],
    rows: StatementRow[],
  ): FinancialStatementColumn[] => {
    const allRows = treeToList(rows, { idFieldKey: 'cells' });
    const grouped = columns.some((column) => column.children?.length);

    /**
     * Sizes a value column using its displayed amounts and optional label.
     * Uses the server key for sortable totals and comparisons and the cell
     * index as the unique ID for repeated values within date groups.
     */
    function valueColumn(
      column: ReportColumn,
      period: boolean,
    ): FinancialStatementColumn {
      const { cellIndex, key, label } = column;
      const account = key === 'name';
      const size =
        account && accountWidth
          ? accountWidth
          : getColumnWidth(
              allRows,
              `cells[${cellIndex}].value`,
              { magicSpacing: spacing, minWidth: account ? 300 : 100 },
              label,
            );
      return {
        id: period ? `period-${cellIndex}` : key,
        header: label,
        accessorFn: (row) =>
          cellIndex == null ? '' : (row.cells[cellIndex]?.value ?? ''),
        size,
        enableSorting: !period && sortableKeys.has(key),
        meta: {
          bodyCellClassName: `td ${key}`,
          bodyCellInnerClassName: 'cell-inner',
          textAlign: account ? 'left' : 'right',
          tabularNums: !account,
          verticalAlign: 'middle',
        },
      };
    }

    /**
     * Maps the account heading, total, or selected date period.
     * Adds the comparison columns when the total has a group header.
     */
    function mapColumn(
      index: number,
      column: ReportColumn,
    ): FinancialStatementColumn {
      const period = column.key.startsWith('date-range');
      if (!column.children?.length) {
        // Cash Flow returns flat columns in cell order without explicit indexes.
        const leaf = valueColumn(
          { ...column, cellIndex: column.cellIndex ?? index },
          period,
        );
        // Give the account header its own band so Blueprint does not repeat it.
        if (grouped && column.key === 'name') {
          return {
            id: 'group-name',
            header: '',
            columns: [leaf],
            enableSorting: false,
          };
        }
        return leaf;
      }

      // Map totals and the supported comparison or percentage columns.
      return {
        id: `group-${column.key}`,
        header: column.label,
        columns: pipe(
          column.children,
          A.map((child) => valueColumn(child, period)),
        ),
        enableSorting: false,
        meta: { textAlign: 'center', verticalAlign: 'middle' },
      };
    }

    const mapped = pipe(columns, A.mapWithIndex(mapColumn));
    const leaves = mapped.flatMap((column) =>
      'columns' in column && column.columns ? column.columns : [column],
    );
    const account = leaves.find((column) => column.id === 'name');
    if (account) {
      // Fill the 600px content area of the smallest financial sheet.
      const width = leaves.reduce((sum, column) => sum + (column.size ?? 0), 0);
      account.size = (account.size ?? 0) + Math.max(0, 600 - width);
    }
    return mapped;
  };
}

export const balanceSheetColumns = financialColumns({
  spacing: 12,
  percentageKeys: ['percentage_of_column', 'percentage_of_row'],
});

export const profitLossColumns = financialColumns({
  spacing: 10,
  percentageKeys: [
    'percentage_column',
    'percentage_row',
    'percentage_income',
    'percentage_expenses',
  ],
});

export const cashFlowColumns = financialColumns({
  spacing: 12,
  accountWidth: 400,
  percentageKeys: [],
});
