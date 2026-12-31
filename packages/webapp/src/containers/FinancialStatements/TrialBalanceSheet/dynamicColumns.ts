import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import * as FO from 'fp-ts/Option';
import intl from 'react-intl-universal';
import type {
  TrialBalanceColumnKey,
  TrialBalanceTableResponse,
} from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { ColumnDef } from '@tanstack/react-table';
import { getColumnWidth, treeToList } from '@/utils';
import { firstMatch, when } from '@/utils/fp';

type TrialBalanceData = TrialBalanceTableResponse['table'];
export type TrialBalanceRow = TrialBalanceData['rows'][number];
type ServerColumn = TrialBalanceData['columns'][number];
type IndexedColumn = ServerColumn & { cellIndex: number };
type TrialBalanceColumn = ColumnDef<BP_TableFeatures, TrialBalanceRow, unknown>;
type ColumnOptions = Pick<TrialBalanceColumn, 'size' | 'meta' | 'cell'>;
type ColumnMatcher = (column: IndexedColumn) => FO.Option<ColumnOptions>;

const ACCOUNT_NAME_COLUMN_WIDTH = 320;
const AMOUNT_COLUMNS_MIN_WIDTH = 120;
const AMOUNT_COLUMNS_MAGIC_SPACING = 10;

/** Matches a trial balance column by its server key. */
const isColumnKey = (key: TrialBalanceColumnKey) => (column: IndexedColumn) =>
  column.key === key;

/** Sizes the account labels and measures formatted amounts across the account tree. */
function dynamicColumnMatchers(rows: TrialBalanceRow[]): ColumnMatcher[] {
  const allRows = treeToList(rows, {});

  /** Keeps numeric headers and values aligned on the right. */
  const amountAccessor = ({
    cellIndex,
    label,
  }: IndexedColumn): ColumnOptions => ({
    size: getColumnWidth(
      allRows,
      `cells[${cellIndex}].value`,
      {
        magicSpacing: AMOUNT_COLUMNS_MAGIC_SPACING,
        minWidth: AMOUNT_COLUMNS_MIN_WIDTH,
      },
      label,
    ),
    meta: { textAlign: 'right', tabularNums: true },
  });

  return [
    when(
      isColumnKey('account'),
      (): ColumnOptions => ({
        size: ACCOUNT_NAME_COLUMN_WIDTH,
        /** Label the total row when the server leaves its account cell blank. */
        cell: ({ row, getValue }) =>
          getValue<string>() ||
          (row.original.rowTypes.includes('TOTAL') ? intl.get('total') : ''),
      }),
    ),
    when(isColumnKey('credit'), amountAccessor),
    when(isColumnKey('debit'), amountAccessor),
    when(isColumnKey('total'), amountAccessor),
  ];
}

/** Maps server-defined trial balance columns to Blueprint in report order. */
export function trialBalancesheetDynamicColumns(
  columns: ServerColumn[],
  rows: TrialBalanceRow[],
) {
  const matchColumn = firstMatch(dynamicColumnMatchers(rows));

  /** Reads the indexed value and applies the first matching presentation rule. */
  const dynamicColumnMapper = (
    index: number,
    column: ServerColumn,
  ): TrialBalanceColumn => {
    const cellIndex = column.cellIndex ?? index;
    const options = FF.pipe(
      matchColumn({ ...column, cellIndex }),
      FO.getOrElse((): ColumnOptions => ({})),
    );
    return {
      id: column.key,
      header: column.label,
      accessorFn: (row) => row.cells[cellIndex]?.value ?? '',
      ...options,
      meta: {
        bodyCellClassName: `td ${column.key}`,
        bodyCellInnerClassName: 'cell-inner',
        verticalAlign: 'middle',
        ...options.meta,
      },
    };
  };

  return FF.pipe(columns, FA.mapWithIndex(dynamicColumnMapper));
}
