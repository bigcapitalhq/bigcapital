import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import { useMemo } from 'react';
import type {
  BalanceSheetColumnKey,
  ProfitLossColumnKey,
} from '@bigcapital/sdk-ts';
import { Align } from '@/constants';
import { getColumnWidth } from '@/utils';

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
export function useStatementColumns<Row>(
  table: { columns: ReportColumn[]; rows: Row[] } | undefined,
  buildColumns: (columns: ReportColumn[], rows: Row[]) => StatementColumn[],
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
  percentageKeys: (BalanceSheetColumnKey | ProfitLossColumnKey)[];
  fallback: ColumnMapper;
}

/**
 * Creates the column mapper for Balance Sheet and Profit & Loss.
 */
function financialColumns({
  spacing,
  percentageKeys,
  fallback,
}: FinancialColumnOptions) {
  const moneyKeys = new Set<string>([...comparisonKeys, ...percentageKeys]);

  return (columns: ReportColumn[], rows: unknown[]): StatementColumn[] => {
    /**
     * Sizes a value column using its displayed amounts and optional label.
     */
    const valueColumn = (column: ReportColumn, label = column.label) => {
      const cell = statementCellColumn(column);

      return {
        ...cell,
        width: getColumnWidth(
          rows,
          cell.accessor,
          { magicSpacing: spacing, minWidth: 100 },
          label,
        ),
        align: Align.Right,
        textOverview: true,
        money: true,
      };
    };

    /**
     * Uses the server key for sortable totals and comparisons.
     */
    const sortableValue: ColumnMapper = (column) => ({
      ...valueColumn(column),
      id: column.key,
    });

    /**
     * Uses the cell accessor as the unique ID within date groups.
     */
    const datePeriodValue: ColumnMapper = (column) => ({
      ...valueColumn(column),
      disableSortBy: true,
    });

    /**
     * Adds the comparison columns when the total has a group header.
     */
    const totalColumn: ColumnMapper = (column) =>
      column.children?.length
        ? {
            ...valueColumn(column),
            ...statementColumnGroup(column, totalChild),
          }
        : { ...sortableValue(column), disableSortBy: false };

    /**
     * Maps totals and the supported comparison or percentage columns.
     */
    const totalChild: ColumnMapper = (column) =>
      column.key === 'total' || moneyKeys.has(column.key)
        ? sortableValue(column)
        : fallback(column);

    /**
     * Maps the account heading, total, or selected date period.
     */
    const mapColumn: ColumnMapper = (column) => {
      if (column.key === 'name') {
        return {
          ...statementAccountColumn(column),
          id: column.key,
          className: column.key,
          width: Math.max(valueColumn(column).width, 300),
        };
      }
      if (column.key === 'total') {
        return totalColumn(column);
      }
      if (column.key.startsWith('date-range')) {
        return column.children?.length
          ? {
              ...statementColumnGroup(column, datePeriodValue),
              textOverview: true,
              money: true,
            }
          : { ...valueColumn(column, ''), disableSortBy: true };
      }
      return fallback(column);
    };

    return pipe(columns, A.map(mapColumn));
  };
}

export const balanceSheetColumns = financialColumns({
  spacing: 12,
  percentageKeys: ['percentage_of_column', 'percentage_of_row'],
  fallback: statementCellColumn,
});

export const profitLossColumns = financialColumns({
  spacing: 10,
  percentageKeys: [
    'percentage_column',
    'percentage_row',
    'percentage_income',
    'percentage_expenses',
  ],
  fallback: (column) => column,
});
