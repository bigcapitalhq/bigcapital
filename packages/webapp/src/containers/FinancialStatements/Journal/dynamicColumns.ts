import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import * as FO from 'fp-ts/Option';
import React, { useMemo } from 'react';
import type {
  JournalColumnKey,
  JournalTableResponse,
} from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { ColumnDef } from '@tanstack/react-table';
import { CLASSES } from '@/constants';
import { firstMatch, when } from '@/utils/fp';

type JournalData = JournalTableResponse['table'];
type ServerColumn = JournalData['columns'][number];
// The SDK leaves transaction metadata unspecified on shared financial rows.
export type JournalRow = Omit<JournalData['rows'][number], 'meta'> & {
  meta?: { referenceType?: string; referenceId?: number };
};
type JournalColumn = ColumnDef<BP_TableFeatures, JournalRow, unknown>;
type ColumnOptions = Pick<JournalColumn, 'size' | 'cell' | 'meta'>;
type ViewDetail = (referenceType: string, referenceId: number) => void;
type ColumnMatcher = (column: ServerColumn) => FO.Option<ColumnOptions>;

/** Matches a server column by its journal key. */
const isColumnKey = (key: JournalColumnKey) => (column: ServerColumn) =>
  column.key === key;

/** Renders the transaction type or number as a link to the detail drawer. */
function createTransactionLinkCell(
  onViewDetail: ViewDetail,
): JournalColumn['cell'] {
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

/** Builds the presentation rules for the dynamic journal columns. */
function dynamicColumnMatchers(onViewDetail: ViewDetail): ColumnMatcher[] {
  const transactionLink = createTransactionLinkCell(onViewDetail);

  /** Keeps debit and credit widths stable across report filters. */
  const numericColumnAccessor = (): ColumnOptions => ({
    size: 180,
    meta: { textAlign: 'right', tabularNums: true },
  });

  return [
    // Date column accessor.
    when(isColumnKey('date'), () => ({ size: 150 })),
    // Transaction type column accessor.
    when(isColumnKey('transaction_type'), () => ({
      size: 180,
      cell: transactionLink,
    })),
    // Transaction number column accessor.
    when(isColumnKey('transaction_number'), () => ({
      size: 105,
      cell: transactionLink,
    })),
    // Description column accessor (muted text in wrapped cell).
    when(isColumnKey('description'), () => ({
      size: 225,
      meta: { bodyCellInnerClassName: `cell-inner ${CLASSES.TEXT_MUTED}` },
    })),
    // Account code column accessor.
    when(isColumnKey('account_code'), () => ({ size: 105 })),
    when(isColumnKey('account_name'), () => ({ size: 225 })),
    when(isColumnKey('credit'), numericColumnAccessor),
    when(isColumnKey('debit'), numericColumnAccessor),
  ];
}

/** Composes the fetched dynamic columns in the order supplied by the server. */
export function dynamicColumns(
  onViewDetail: ViewDetail,
  columns: ServerColumn[],
) {
  const matchColumn = firstMatch(dynamicColumnMatchers(onViewDetail));

  /** Maps the common accessor and applies the first matching column rule. */
  const dynamicColumnMapper = (
    index: number,
    column: ServerColumn,
  ): JournalColumn => {
    const cellIndex = column.cellIndex ?? index;
    const options = FF.pipe(
      matchColumn(column),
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

/** Retrieves the table columns of the journal sheet. */
export function useJournalSheetColumns(
  table: JournalData | undefined,
  onViewDetail: ViewDetail,
) {
  return useMemo(
    () => dynamicColumns(onViewDetail, table?.columns ?? []),
    [table?.columns, onViewDetail],
  );
}
