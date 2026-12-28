import { ArrowRightIcon } from '@blueprintjs/icons/next';
import { useMemo } from 'react';
import { createBankFeedColumns } from '../components/bankFeedColumns';
import type { BankTransactionsListPage } from '@bigcapital/sdk-ts';

export type RecognizedTransactionRow = NonNullable<
  BankTransactionsListPage['data']
>[number];

/**
 * Shows the rule's proposed category and target account together.
 */
function recognizeAccessor(transaction: RecognizedTransactionRow) {
  return (
    <>
      <span>{transaction.assignedCategoryFormatted}</span>
      <ArrowRightIcon
        color={'#8F99A8'}
        size={12}
        style={{ marginLeft: 8, marginRight: 8 }}
      />
      <span>{transaction.assignedAccountName}</span>
    </>
  );
}

/**
 * Retrieves the recognized transactions table columns.
 */
export function useRecognizedTransactionsColumns() {
  return useMemo(
    /**
     * Places the assignment and matching rule before the amount columns.
     */
    () =>
      createBankFeedColumns<RecognizedTransactionRow>([
        {
          accessorKey: 'assignedCategoryFormatted',
          header: 'Recognize',
          size: 260,
          /**
           * Displays the complete recognition while sorting on the category.
           */
          cell: ({ row }) => recognizeAccessor(row.original),
        },
        {
          accessorKey: 'bankRuleName',
          header: 'Rule',
          size: 160,
        },
      ]),
    [],
  );
}
