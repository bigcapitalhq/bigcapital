import { useAccountTransactionsContext } from '../AccountTransactionsProvider';
import { BankAccountDataTable } from '../components/BankAccountDataTable';
import { usePendingTransactionsTableColumns } from './_hooks';
import { usePendingTransactionsContext } from './PendingTransactionsTableBoot';
import { isSmallTableSize, TABLES } from '@/constants/tables';

export function PendingTransactionsDataTable() {
  const columns = usePendingTransactionsTableColumns();
  const { cashflowTransactionsSettings } = useAccountTransactionsContext();
  const {
    pendingTransactions,
    isPendingTransactionsLoading,
    isPendingTransactionFetching,
  } = usePendingTransactionsContext();

  return (
    <BankAccountDataTable
      tableName={TABLES.PENDING_BANK_TRANSACTIONS}
      columns={columns}
      data={pendingTransactions}
      getRowId={(row, index) => row.plaidTransactionId ?? String(index)}
      rowHeight={
        isSmallTableSize(cashflowTransactionsSettings?.tableSize) ? 32 : 40
      }
      loading={isPendingTransactionsLoading}
      fetching={isPendingTransactionFetching}
      emptyMessage="There is no pending transactions in the current account."
    />
  );
}
