import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import * as FO from 'fp-ts/Option';
import React, { useMemo } from 'react';
import type {
  GeneralLedgerColumnKey,
  GeneralLedgerTableResponse,
} from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { ColumnDef } from '@tanstack/react-table';
import { CLASSES } from '@/constants';
import { getColumnWidth, treeToList } from '@/utils';
import { firstMatch, when } from '@/utils/fp';

type GeneralLedgerData = GeneralLedgerTableResponse['table'];
type ServerColumn = GeneralLedgerData['columns'][number];
// The SDK leaves transaction metadata unspecified on shared financial rows.
export type GeneralLedgerRow = Omit<
  GeneralLedgerData['rows'][number],
  'meta'
> & {
  meta?: { referenceType?: string; referenceId?: number };
};
type GeneralLedgerColumn = ColumnDef<
  BP_TableFeatures,
  GeneralLedgerRow,
  unknown
>;
type ColumnOptions = Pick<GeneralLedgerColumn, 'size' | 'cell' | 'meta'>;
type ViewDetail = (referenceType: string, referenceId: number) => void;
type IndexedColumn = ServerColumn & { cellIndex: number };
type ColumnMatcher = (column: IndexedColumn) => FO.Option<ColumnOptions>;

/** Matches a server column by its general ledger key. */
const isColumnKey = (key: GeneralLedgerColumnKey) => (column: IndexedColumn) =>
  column.key === key;

/** Renders the transaction type or number as a link to the detail drawer. */
function createTransactionLinkCell(
  onViewDetail: ViewDetail,
): GeneralLedgerColumn['cell'] {
  /** Keeps rows without a transaction reference as plain text. */
  return function TransactionLinkCell({ getValue, row }) {
    const { referenceType, referenceId } = row.original.meta ?? {};
    if (!referenceType || !referenceId) {
      return getValue<string>();
    }

    /** Opens the referenced transaction without selecting the cell. */
    const handleClick = (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onViewDetail(referenceType, referenceId);
    };

    return React.createElement(
      'a',
      { className: CLASSES.TEXT_LINK, onClick: handleClick },
      getValue<string>(),
    );
  };
}

/** Builds the presentation rules for the dynamic general ledger columns. */
function dynamicColumnMatchers(
  onViewDetail: ViewDetail,
  rows: GeneralLedgerRow[],
): ColumnMatcher[] {
  const transactionLink = createTransactionLinkCell(onViewDetail);

  // Include nested transactions and balances, which have cells but no row ID.
  const allRows = treeToList(rows, { idFieldKey: 'cells' });

  /** Sizes each numeric column from its header and formatted ledger values. */
  const numericColumnAccessor = ({
    cellIndex,
    label,
  }: IndexedColumn): ColumnOptions => ({
    size: getColumnWidth(
      allRows,
      `cells[${cellIndex}].value`,
      { magicSpacing: 10, minWidth: 100 },
      label,
    ),
    meta: { textAlign: 'right', tabularNums: true },
  });

  return [
    // Date column accessor.
    when(isColumnKey('date'), () => ({ size: 160 })),
    // Transaction type column accessor.
    when(isColumnKey('reference_type'), () => ({
      size: 160,
      cell: transactionLink,
    })),
    // Transaction number column accessor.
    when(isColumnKey('reference_number'), () => ({
      size: 120,
      cell: transactionLink,
    })),
    // Description column accessor (muted text in wrapped cell).
    when(isColumnKey('description'), () => ({
      size: 200,
      meta: { bodyCellInnerClassName: `cell-inner ${CLASSES.TEXT_MUTED}` },
    })),
    when(isColumnKey('account_name'), () => ({ size: 225 })),
    when(isColumnKey('credit'), numericColumnAccessor),
    when(isColumnKey('debit'), numericColumnAccessor),
    when(isColumnKey('amount'), numericColumnAccessor),
    when(isColumnKey('running_balance'), numericColumnAccessor),
  ];
}

/** Composes the fetched dynamic columns in the order supplied by the server. */
export function dynamicColumns(
  onViewDetail: ViewDetail,
  columns: ServerColumn[],
  rows: GeneralLedgerRow[],
) {
  const matchColumn = firstMatch(dynamicColumnMatchers(onViewDetail, rows));

  /** Maps the common accessor and applies the first matching column rule. */
  const dynamicColumnMapper = (
    index: number,
    column: ServerColumn,
  ): GeneralLedgerColumn => {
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

/** Retrieves the table columns of the general ledger sheet. */
export function useGeneralLedgerTableColumns(
  table: GeneralLedgerData | undefined,
  onViewDetail: ViewDetail,
) {
  return useMemo(
    () => dynamicColumns(onViewDetail, table?.columns ?? [], table?.rows ?? []),
    [table?.columns, table?.rows, onViewDetail],
  );
}
