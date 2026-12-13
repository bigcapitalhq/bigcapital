import { Classes } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import intl from 'react-intl-universal';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { getColumnWidth } from '@/utils';

export type StatementTransaction = {
  formattedDate?: string;
  description?: string;
  payee?: string;
  referenceNo?: string;
  formattedDepositAmount?: string;
  formattedWithdrawalAmount?: string;
};

const money = { textAlign: 'right', tabularNums: true } as const;

export function statementColumns<T extends StatementTransaction>(rows?: T[]) {
  const column = createColumnHelper<BP_TableFeatures, T>();
  const amountWidth = (
    field: 'formattedDepositAmount' | 'formattedWithdrawalAmount',
  ) =>
    rows
      ? getColumnWidth(rows, field, { magicSpacing: 10, minWidth: 130 })
      : 130;

  // Recognized and Excluded saved widths under the original accessor keys.
  const ids = rows
    ? {
        date: 'formattedDate',
        deposit: 'formattedDepositAmount',
        withdrawal: 'formattedWithdrawalAmount',
      }
    : { date: 'date', deposit: 'deposit', withdrawal: 'withdrawal' };

  return {
    details: [
      column.accessor((row) => row.formattedDate, {
        id: ids.date,
        header: intl.get('date'),
        size: 115,
      }),
      column.accessor((row) => row.description, {
        id: 'description',
        header: intl.get('description'),
        size: 260,
        meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
      }),
      column.accessor((row) => row.payee, {
        id: 'payee',
        header: 'Payee',
        size: 150,
      }),
    ],
    reference: column.accessor((row) => row.referenceNo, {
      id: 'reference_number',
      header: 'Ref.#',
      size: 120,
    }),
    amounts: [
      column.accessor((row) => row.formattedDepositAmount, {
        id: ids.deposit,
        header: intl.get('banking.label.deposit'),
        size: amountWidth('formattedDepositAmount'),
        meta: money,
      }),
      column.accessor((row) => row.formattedWithdrawalAmount, {
        id: ids.withdrawal,
        header: intl.get('banking.label.withdrawal'),
        size: amountWidth('formattedWithdrawalAmount'),
        meta: money,
      }),
    ],
  };
}
