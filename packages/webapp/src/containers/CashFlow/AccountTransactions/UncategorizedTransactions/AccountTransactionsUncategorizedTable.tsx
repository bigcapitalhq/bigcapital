import { Intent } from '@blueprintjs/core';
import { useAccountTransactionsContext } from '../AccountTransactionsProvider';
import { useAccountUncategorizedTransactionsContext } from '../AllTransactionsUncategorizedBoot';
import { BankAccountDataTable } from '../components/BankAccountDataTable';
import { ActionsMenu } from './components';
import { useAccountUncategorizedTransactionsColumns } from './hooks';
import type { UncategorizedTransactionRow } from './hooks';
import { AppToaster } from '@/components';
import { isSmallTableSize, TABLES } from '@/constants/tables';
import { useExcludeUncategorizedTransaction } from '@/hooks/query/banking';
import {
  useAddTransactionsToCategorizeSelected,
  useSetTransactionsToCategorizeSelected,
} from '@/hooks/state/banking';
import {
  isMultipleCategorization,
  setUncategorizedTransactionsSelected,
} from '@/store/banking/banking.reducer';
import { useAppDispatch, useAppSelector } from '@/store/hooks';

const getTransactionId = (transaction: UncategorizedTransactionRow) =>
  transaction.id;
const getRowId = (transaction: UncategorizedTransactionRow, index: number) =>
  String(transaction.id ?? `missing-${index}`);

export function AccountTransactionsUncategorizedTable() {
  const dispatch = useAppDispatch();
  const selectedIds = useAppSelector(
    (state) => state.plaid.uncategorizedTransactionsSelected,
  );
  const enableMultipleCategorization = useAppSelector(isMultipleCategorization);
  const addTransactionsToCategorizeSelected =
    useAddTransactionsToCategorizeSelected();
  const setTransactionsToCategorizeSelected =
    useSetTransactionsToCategorizeSelected();
  const columns = useAccountUncategorizedTransactionsColumns(
    enableMultipleCategorization,
  );
  const { cashflowTransactionsSettings } = useAccountTransactionsContext();
  const {
    uncategorizedTransactions,
    isUncategorizedTransactionsLoading,
    isUncategorizedTransactionFetching,
  } = useAccountUncategorizedTransactionsContext();

  const { mutateAsync: excludeTransaction } =
    useExcludeUncategorizedTransaction();

  const handleCellClick = ({ id }: UncategorizedTransactionRow) => {
    if (id == null) return;
    if (enableMultipleCategorization) {
      addTransactionsToCategorizeSelected(id);
    } else {
      setTransactionsToCategorizeSelected([id]);
    }
  };

  const handleCategorizeBtnClick = (
    transaction: UncategorizedTransactionRow,
  ) => {
    if (transaction.id == null) return;
    setTransactionsToCategorizeSelected([transaction.id]);
  };
  const handleExcludeTransaction = (
    transaction: UncategorizedTransactionRow,
  ) => {
    if (transaction.id == null) return;
    excludeTransaction(transaction.id)
      .then(() => {
        AppToaster.show({
          intent: Intent.SUCCESS,
          message: 'The bank transaction has been excluded successfully.',
        });
      })
      .catch(() => {
        AppToaster.show({
          intent: Intent.DANGER,
          message: 'Something went wrong.',
        });
      });
  };

  return (
    <BankAccountDataTable<UncategorizedTransactionRow>
      tableName={TABLES.UNCATEGORIZED_BANK_TRANSACTION}
      columns={columns}
      data={uncategorizedTransactions}
      getRowId={getRowId}
      rowHeight={
        isSmallTableSize(cashflowTransactionsSettings?.tableSize) ? 34 : 40
      }
      loading={isUncategorizedTransactionsLoading}
      fetching={isUncategorizedTransactionFetching}
      emptyMessage="There is no uncategorized transactions in the current account."
      selection={{
        ids: selectedIds,
        getId: getTransactionId,
        onChange: (transactionIds) =>
          dispatch(setUncategorizedTransactionsSelected({ transactionIds })),
      }}
      onRowClick={handleCellClick}
      renderMenu={(row) => (
        <ActionsMenu
          row={row}
          payload={{
            onExclude: handleExcludeTransaction,
            onCategorize: handleCategorizeBtnClick,
          }}
        />
      )}
    />
  );
}
