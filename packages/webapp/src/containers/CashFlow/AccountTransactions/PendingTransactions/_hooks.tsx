import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import { statementColumns } from '../components/statementColumns';
import type { PendingTransactionRow } from './PendingTransactionsTableBoot';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';

const column = createColumnHelper<BP_TableFeatures, PendingTransactionRow>();

export function usePendingTransactionsTableColumns() {
  return useMemo(() => {
    const { details, reference, amounts } =
      statementColumns<PendingTransactionRow>();
    return column.columns([...details, reference, ...amounts]);
  }, []);
}
