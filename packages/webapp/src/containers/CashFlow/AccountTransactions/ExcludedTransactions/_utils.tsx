import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import { statementColumns } from '../components/statementColumns';
import type { ExcludedBankTransactionsListPage } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';

export type ExcludedTransactionRow = NonNullable<
  ExcludedBankTransactionsListPage['data']
>[number] & {
  // `id` is sent by the runtime but not declared on the SDK DTO.
  id?: number;
};

const column = createColumnHelper<BP_TableFeatures, ExcludedTransactionRow>();

export function useExcludedTransactionsColumns(rows: ExcludedTransactionRow[]) {
  return useMemo(() => {
    const { details, amounts } = statementColumns(rows);
    return column.columns([...details, ...amounts]);
  }, [rows]);
}
