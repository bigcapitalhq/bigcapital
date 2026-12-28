import { Classes } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';

type BankFeedRow = {
  // The SDK leaves excluded and pending dates untyped. Only formattedDate is rendered.
  date: unknown;
  formattedDate?: string;
  description?: string;
  payee?: string;
  deposit?: number;
  withdrawal?: number;
  formattedDepositAmount?: string;
  formattedWithdrawalAmount?: string;
};

export const bankFeedReferenceColumn = {
  accessorKey: 'referenceNo',
  id: 'reference_number',
  header: 'Ref.#',
  size: 110,
} as const;

/**
 * Sorts dates and amounts by their raw values while showing the server's formatting.
 */
export function createBankFeedColumns<T extends BankFeedRow>(
  details: BP_TableProps<T>['columns'] = [],
): BP_TableProps<T>['columns'] {
  // Fixed defaults leave spare space for ghost cells and respect saved column sizes.
  return [
    {
      accessorKey: 'date',
      header: intl.get('date'),
      size: 120,
      /**
       * Displays the account's formatted date.
       */
      cell: ({ row }) => row.original.formattedDate,
    },
    {
      accessorKey: 'description',
      header: intl.get('description'),
      size: 290,
      meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
    },
    {
      accessorKey: 'payee',
      header: 'Payee',
      size: 150,
    },
    ...details,
    {
      accessorKey: 'deposit',
      header: intl.get('banking.label.deposit'),
      size: 140,
      meta: { textAlign: 'right', tabularNums: true },
      /**
       * Shows the formatted deposit or a blank for withdrawals.
       */
      cell: ({ row }) => row.original.formattedDepositAmount,
    },
    {
      accessorKey: 'withdrawal',
      header: intl.get('banking.label.withdrawal'),
      size: 150,
      meta: { textAlign: 'right', tabularNums: true },
      /**
       * Shows the formatted withdrawal or a blank for deposits.
       */
      cell: ({ row }) => row.original.formattedWithdrawalAmount,
    },
  ];
}
