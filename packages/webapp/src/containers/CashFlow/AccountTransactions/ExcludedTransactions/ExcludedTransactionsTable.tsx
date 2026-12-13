import { Intent } from '@blueprintjs/core';
import { BankAccountDataTable } from '../components/BankAccountDataTable';
import { ActionsMenu } from './_components';
import { useExcludedTransactionsColumns } from './_utils';
import { useExcludedTransactionsBoot } from './ExcludedTransactionsTableBoot';
import type { ExcludedTransactionRow } from './_utils';
import { AppToaster } from '@/components';
import { TABLES } from '@/constants/tables';
import { useUnexcludeUncategorizedTransaction } from '@/hooks/query/banking';
import { setExcludedTransactionsSelected } from '@/store/banking/banking.reducer';
import { useAppDispatch, useAppSelector } from '@/store/hooks';

const getTransactionId = (transaction: ExcludedTransactionRow) =>
  transaction.id;
const getRowId = (transaction: ExcludedTransactionRow, index: number) =>
  String(transaction.id ?? `missing-${index}`);

export function ExcludedTransactionsTable() {
  const dispatch = useAppDispatch();
  const selectedIds = useAppSelector(
    (state) => state.plaid.excludedTransactionsSelected,
  );
  const {
    excludedBankTransactions,
    isExcludedTransactionsLoading,
    isExcludedTransactionsFetching,
  } = useExcludedTransactionsBoot();
  const { mutateAsync: unexcludeBankTransaction } =
    useUnexcludeUncategorizedTransaction();

  const columns = useExcludedTransactionsColumns(excludedBankTransactions);

  const handleRestoreClick = (transaction: ExcludedTransactionRow) => {
    if (transaction.id == null) return;
    unexcludeBankTransaction(transaction.id)
      .then(() => {
        AppToaster.show({
          message: 'The excluded bank transaction has been restored.',
          intent: Intent.SUCCESS,
        });
      })
      .catch(() => {
        AppToaster.show({
          message: 'Something went wrong.',
          intent: Intent.DANGER,
        });
      });
  };

  return (
    <BankAccountDataTable
      tableName={TABLES.UNCATEGORIZED_ACCOUNT_TRANSACTIONS}
      columns={columns}
      data={excludedBankTransactions}
      getRowId={getRowId}
      rowHeight={32}
      loading={isExcludedTransactionsLoading}
      fetching={isExcludedTransactionsFetching}
      emptyMessage="There is no excluded bank transactions."
      selection={{
        ids: selectedIds,
        getId: getTransactionId,
        onChange: (ids) => dispatch(setExcludedTransactionsSelected({ ids })),
      }}
      renderMenu={(row) => (
        <ActionsMenu row={row} payload={{ onRestore: handleRestoreClick }} />
      )}
    />
  );
}
