import { Classes } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import {
  handleViewTransactionDetail,
  hasTransactionDrawer,
} from '../utils/transactionDrawer';
import styles from './JournalTable.module.scss';
import type { TransactionReference } from '../utils/transactionDrawer';
import type {
  JournalColumnKey,
  JournalTableResponse,
} from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { CellContext } from '@tanstack/react-table';
import { ButtonLink } from '@/components/Button/ButtonLink';
import { useDrawerActions } from '@/hooks/state/dashboard';

type JournalData = JournalTableResponse['table'];

// The SDK leaves transaction metadata untyped, and spacer rows have no row type.
export type JournalRow = Pick<JournalData['rows'][number], 'cells'> & {
  rowTypes?: string[];
  meta?: Partial<TransactionReference>;
};

const column = createColumnHelper<BP_TableFeatures, JournalRow>();

// Fixed widths in pixels for all Journal columns, including debit and credit.
const COLUMN_WIDTHS: Record<JournalColumnKey, number> = {
  date: 110,
  transaction_type: 170,
  transaction_number: 110,
  description: 160,
  account_code: 100,
  account_name: 190,
  debit: 160,
  credit: 160,
};

/** Renders a transaction type or number as a link to the underlying detail drawer. */
function TransactionLinkCell({
  row,
  getValue,
}: CellContext<BP_TableFeatures, JournalRow, string>) {
  const { openDrawer } = useDrawerActions();
  const { referenceType, referenceId } = row.original.meta ?? {};
  const value = getValue();

  if (
    !value ||
    !referenceType ||
    !referenceId ||
    !hasTransactionDrawer(referenceType)
  ) {
    return value;
  }

  /** Opens the detail drawer of the given transaction reference. */
  const handleClick = () => {
    handleViewTransactionDetail({ referenceType, referenceId }, openDrawer);
  };

  return (
    <ButtonLink
      type="button"
      title={value}
      className={styles.transactionLink}
      onClick={handleClick}
    >
      {value}
    </ButtonLink>
  );
}

/** Composes the server's dynamic columns using each column's label and cell position. */
function dynamicColumns(columns: JournalData['columns']) {
  const definitions = columns.map(
    /** Aligns amounts, mutes descriptions and links both transaction columns. */
    ({ key, label, cellIndex }, index) => {
      const position = cellIndex ?? index;
      const isAmount = key === 'debit' || key === 'credit';
      const isTransaction =
        key === 'transaction_type' || key === 'transaction_number';

      return column.accessor(
        /** Reads the formatted value at the server-provided cell index. */
        (row) => row.cells[position]?.value ?? '',
        {
          id: key,
          header: label,
          size: COLUMN_WIDTHS[key],
          meta: {
            textAlign: isAmount ? 'right' : 'left',
            tabularNums: isAmount,
            bodyCellInnerClassName:
              key === 'description' ? Classes.TEXT_MUTED : 'cell-inner',
          },
          ...(isTransaction ? { cell: TransactionLinkCell } : {}),
        },
      );
    },
  );
  return column.columns(definitions);
}

/** Keeps fixed-width Journal columns stable when only the report rows change. */
export function useJournalSheetColumns(
  columns: JournalData['columns'] | undefined,
) {
  return useMemo(
    /** Rebuild the definitions only when the server's columns change. */
    () => dynamicColumns(columns ?? []),
    [columns],
  );
}
