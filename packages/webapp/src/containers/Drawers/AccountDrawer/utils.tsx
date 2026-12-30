import { Classes } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import { useAccountDrawerContext } from './AccountDrawerProvider';
import { useAccountDrawerTableOptionsContext } from './AccountDrawerTableOptionsProvider';
import type { AccountTransactionsList } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { CellContext } from '@tanstack/react-table';

type Transaction = AccountTransactionsList[number];

const column = createColumnHelper<BP_TableFeatures, Transaction>();
const amountColumn = {
  size: 140,
  meta: { textAlign: 'right', tabularNums: true },
} as const;

/** Displays the formatted field while leaving the raw accessor available for sorting. */
function formattedCell(field: keyof Transaction) {
  /** Keeps the full value available on hover when the column truncates it. */
  return ({ row }: CellContext<BP_TableFeatures, Transaction>) => {
    const text = String(row.original[field] ?? '');
    return <span title={text}>{text}</span>;
  };
}

/** Loads older postings when the virtualizer mounts the final row within its overscan. */
function LoadNextPage() {
  const {
    transactionsQuery: { hasNextPage, isFetching, isError, fetchNextPage },
  } = useAccountDrawerContext();

  React.useEffect(
    /** Pause automatic fetching on failure until the user retries. */
    () => {
      if (hasNextPage && !isFetching && !isError) {
        void fetchNextPage({ cancelRefetch: false });
      }
    },
    [hasNextPage, isFetching, isError, fetchNextPage],
  );

  return null;
}

const formattedDate = formattedCell('formattedDate');

/** Places the fetch trigger on the last displayed row even after sorting. */
function transactionDateCell(
  context: CellContext<BP_TableFeatures, Transaction>,
) {
  const lastRow = context.table.getRowModel().rows.at(-1);
  return (
    <>
      {formattedDate(context)}
      {context.row === lastRow && <LoadNextPage />}
    </>
  );
}

/** Uses foreign amounts for both display and sorting without changing column IDs. */
function inForeignCurrency(transaction: Transaction): Transaction {
  return {
    ...transaction,
    debit: transaction.fcDebit,
    credit: transaction.fcCredit,
    formattedDebit: transaction.formattedFcDebit,
    formattedCredit: transaction.formattedFcCredit,
  };
}

/** Builds the read-only transaction table for the selected currency. */
export function useAccountReadEntriesTable(
  transactions?: AccountTransactionsList,
) {
  const { isFCYCurrencyType } = useAccountDrawerTableOptionsContext();

  const data = React.useMemo(
    /** Refreshes the sorted rows when the selected currency changes. */
    () =>
      (isFCYCurrencyType
        ? transactions?.map(inForeignCurrency)
        : transactions) ?? [],
    [transactions, isFCYCurrencyType],
  );

  const columns = React.useMemo(
    /** Keeps the four widths within the narrowest account drawer. */
    () =>
      column.columns([
        column.accessor('date', {
          header: intl.get('transaction_date'),
          size: 165,
          cell: transactionDateCell,
        }),
        column.accessor('transactionTypeFormatted', {
          header: intl.get('transaction_type'),
          size: 190,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
          cell: formattedCell('transactionTypeFormatted'),
        }),
        column.accessor('debit', {
          header: intl.get('debit'),
          ...amountColumn,
          cell: formattedCell('formattedDebit'),
        }),
        column.accessor('credit', {
          header: intl.get('credit'),
          ...amountColumn,
          cell: formattedCell('formattedCredit'),
        }),
      ]),
    [],
  );
  return { columns, data };
}
