import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import * as FO from 'fp-ts/Option';
import { Align } from '@/constants';
import { getColumnWidth } from '@/utils';
import { firstMatch, when } from '@/utils/fp';

type AlignValue = (typeof Align)[keyof typeof Align];

interface BudgetVsActualTableColumn {
  key?: string;
  label?: string;
  cellIndex?: number;
  children?: BudgetVsActualTableColumn[];
  Header?: string;
  id?: string;
  accessor?: string;
  className?: string;
  width?: number;
  sticky?: AlignValue;
  textOverview?: boolean;
  align?: AlignValue;
  disableSortBy?: boolean;
  columns?: BudgetVsActualTableColumn[];
}

type ColumnMapper = (
  data: any[],
) => (column: BudgetVsActualTableColumn) => BudgetVsActualTableColumn;

type ColumnMatcher = (
  column: BudgetVsActualTableColumn,
) => FO.Option<BudgetVsActualTableColumn>;

const getTableCellValueAccessor = (index: number) => `cells[${index}].value`;

const isAccountColumn = (column: BudgetVsActualTableColumn) =>
  column.key === 'account';

const isGroupColumn = (column: BudgetVsActualTableColumn) =>
  Array.isArray(column.children) && column.children.length > 0;

/**
 * The period columns carry a dynamic suffix (e.g. `budget_2025-01`), so the
 * money columns are matched by prefix/known total keys instead of exact keys.
 */
const isMoneyColumn = (column: BudgetVsActualTableColumn) => {
  const key = column.key;
  return (
    !!key &&
    (key.startsWith('budget_') ||
      key.startsWith('actual_') ||
      key.startsWith('difference_') ||
      key.startsWith('difference_percentage_') ||
      [
        'total_budget',
        'total_actual',
        'total_difference',
        'total_difference_percentage',
      ].includes(key))
  );
};

const accountAccessor: ColumnMapper = (_data) => (column) => ({
  key: column.key,
  Header: column.label,
  accessor: getTableCellValueAccessor(column.cellIndex as number),
  sticky: 'left',
  width: 300,
  textOverview: true,
  disableSortBy: true,
});

const moneyAccessor: ColumnMapper = (data) => (column) => {
  const accessor = getTableCellValueAccessor(column.cellIndex as number);

  return {
    key: column.key,
    id: column.key,
    Header: column.label,
    accessor,
    className: column.key,
    width: getColumnWidth(data, accessor, { minWidth: 120 }),
    align: Align.Right,
    disableSortBy: true,
  };
};

/**
 * Grouped columns mapper.
 *
 * The report emits a parent column per period (plus the total group) with
 * sub-columns for the budget, actual and the optional difference columns.
 * Recursively maps the children so each leaf keeps its own cell accessor.
 */
const groupAccessor: ColumnMapper = (data) => (column) => ({
  key: column.key,
  Header: column.label,
  columns: FA.map((child: BudgetVsActualTableColumn) =>
    dynamicColumnMapper(data)(child),
  )(column.children ?? []),
  align: Align.Center,
  disableSortBy: true,
});

const dynamicColumnMatchers = (data: any[]): ColumnMatcher[] => [
  when(isGroupColumn, groupAccessor(data)),
  when(isAccountColumn, accountAccessor(data)),
  when(isMoneyColumn, moneyAccessor(data)),
];

const dynamicColumnMapper =
  (data: any[]) =>
  (column: BudgetVsActualTableColumn): BudgetVsActualTableColumn =>
    FF.pipe(
      column,
      firstMatch(dynamicColumnMatchers(data)),
      FO.match(() => column, FF.identity),
    );

export const budgetVsActualDynamicColumns = (
  columns: Record<string, any>[] = [],
  data: any[] = [],
) => {
  return FF.pipe(columns, FA.map(dynamicColumnMapper(data)));
};
