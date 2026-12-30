import { Button, Classes } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import {
  handleViewTransactionDetail,
  hasTransactionDrawer,
} from '../utils/transactionDrawer';
import styles from './GeneralLedgerTable.module.scss';
import type { TransactionReference } from '../utils/transactionDrawer';
import type {
  GeneralLedgerColumnKey,
  GeneralLedgerTableResponse,
} from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { CellContext, HeaderContext } from '@tanstack/react-table';
import { ButtonLink } from '@/components/Button/ButtonLink';
import { useDrawerActions } from '@/hooks/state/dashboard';

type LedgerData = GeneralLedgerTableResponse['table'];

// The SDK leaves transaction references untyped at every depth of the ledger.
export type LedgerRow = Pick<
  LedgerData['rows'][number],
  'cells' | 'rowTypes'
> & {
  meta?: Partial<TransactionReference>;
  children?: LedgerRow[];
};

const column = createColumnHelper<BP_TableFeatures, LedgerRow>();

const COLUMN_WIDTHS: Record<GeneralLedgerColumnKey, number> = {
  date: 135,
  account_name: 195,
  reference_type: 165,
  reference_number: 150,
  description: 135,
  credit: 120,
  debit: 120,
  amount: 125,
  running_balance: 165,
};

/** Identifies numeric columns for alignment and negative amount formatting. */
export function isAmountColumn(key: string) {
  return (
    key === 'credit' ||
    key === 'debit' ||
    key === 'amount' ||
    key === 'running_balance'
  );
}

/** Adds the expand-all control to the date column header. */
function DateHeader({
  table,
  label,
}: HeaderContext<BP_TableFeatures, LedgerRow, string> & { label: string }) {
  const expanded = table.getIsAllRowsExpanded();

  return (
    <>
      <Button
        className={styles.expandAll}
        minimal
        size="small"
        icon={expanded ? 'caret-down' : 'caret-right'}
        aria-label={intl.get(
          expanded ? 'accounts.collapse_all' : 'accounts.expand_all',
        )}
        aria-expanded={expanded}
        disabled={!table.getCanSomeRowsExpand()}
        onClick={table.getToggleAllRowsExpandedHandler()}
      />
      {label}
    </>
  );
}

/** Renders the transaction type or number as a link to its detail drawer. */
function TransactionLinkCell({
  row,
  getValue,
}: CellContext<BP_TableFeatures, LedgerRow, string>) {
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
      className={styles.transactionLink}
      onClick={handleClick}
    >
      {value}
    </ButtonLink>
  );
}

/** Maps the report's column labels and cell positions to fixed-width ledger columns. */
function dynamicColumns(columns: LedgerData['columns']) {
  const definitions = columns.map(
    /** Maps account names, transaction links, muted descriptions and numeric columns. */
    ({ key, label, cellIndex }, index) => {
      const position = cellIndex ?? index;
      const isAmount = isAmountColumn(key);
      const isTransaction =
        key === 'reference_type' || key === 'reference_number';

      return column.accessor(
        /** Reads the formatted cell at the server-provided position. */
        (row) => row.cells[position]?.value ?? '',
        {
          id: key,
          header:
            key === 'date'
              ? /** Keeps the report's localized date label beside the expansion toggle. */
                (context) => <DateHeader {...context} label={label} />
              : label,
          size: COLUMN_WIDTHS[key],
          meta: {
            textAlign: isAmount ? 'right' : 'left',
            tabularNums: isAmount,
            bodyCellClassName: key,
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

/** Retrieves the G/L sheet table columns without recalculating widths when rows change. */
export function useGeneralLedgerTableColumns(
  columns: LedgerData['columns'] | undefined,
) {
  return useMemo(
    /** Rebuild the definitions only when the report columns change. */
    () => dynamicColumns(columns ?? []),
    [columns],
  );
}
