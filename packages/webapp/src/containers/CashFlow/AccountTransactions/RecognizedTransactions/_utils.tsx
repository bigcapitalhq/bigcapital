import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import { statementColumns } from '../components/statementColumns';
import type { BankTransactionsListPage } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { Icon } from '@/components';

export type RecognizedTransactionRow = NonNullable<
  BankTransactionsListPage['data']
>[number];

const recognizeAccessor = (transaction: RecognizedTransactionRow) => {
  return (
    <>
      <span>{transaction.assignedCategoryFormatted}</span>
      <Icon
        icon={'arrowRight'}
        color={'#8F99A8'}
        iconSize={12}
        style={{ marginLeft: 8, marginRight: 8 }}
      />
      <span>{transaction.assignedAccountName}</span>
    </>
  );
};

const column = createColumnHelper<BP_TableFeatures, RecognizedTransactionRow>();

export function useRecognizedTransactionsColumns(
  rows: RecognizedTransactionRow[],
) {
  return useMemo(() => {
    const { details, amounts } = statementColumns(rows);
    return column.columns([
      ...details,
      column.accessor(
        (row) =>
          [row.assignedCategoryFormatted, row.assignedAccountName].join(' → '),
        {
          id: 'recognize',
          header: 'Recognize',
          size: 245,
          cell: ({ row }) => recognizeAccessor(row.original),
        },
      ),
      column.accessor('bankRuleName', { header: 'Rule', size: 145 }),
      ...amounts,
    ]);
  }, [rows]);
}
