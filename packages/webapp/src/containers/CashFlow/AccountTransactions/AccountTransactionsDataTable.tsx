import { Intent } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useAccountTransactionsAllContext } from './AccountTransactionsAllBoot';
import { ActionsMenu, useAccountTransactionsColumns } from './components';
import { BankAccountDataTable } from './components/BankAccountDataTable';
import { handleCashFlowTransactionType } from './utils';
import type { AccountTransactionRow } from './components';
import { AppToaster } from '@/components';
import { TABLES } from '@/constants/tables';
import { useUncategorizeTransaction } from '@/hooks/query';
import { useUnmatchMatchedUncategorizedTransaction } from '@/hooks/query/banking';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { setCategorizedTransactionsSelected } from '@/store/banking/banking.reducer';
import { useAppDispatch, useAppSelector } from '@/store/hooks';

const getRowId = (transaction: AccountTransactionRow, index: number) =>
  `${transaction.referenceType}:${transaction.referenceId}:${index}`;
const getBankTransactionId = (transaction: AccountTransactionRow) =>
  transaction.uncategorizedTransactionId;

export function AccountTransactionsDataTable() {
  const dispatch = useAppDispatch();
  const selectedIds = useAppSelector(
    (state) => state.plaid.categorizedTransactionsSelected,
  );
  const { openDrawer } = useDrawerActions();
  const columns = useAccountTransactionsColumns();
  const {
    cashflowTransactions,
    isCashFlowTransactionsLoading,
    isCashFlowTransactionsFetching,
  } = useAccountTransactionsAllContext();

  const { mutateAsync: uncategorizeTransaction } = useUncategorizeTransaction();
  const { mutateAsync: unmatchTransaction } =
    useUnmatchMatchedUncategorizedTransaction();

  // Handles the unmatching the matched transaction.
  const handleUnmatchTransaction = (transaction: AccountTransactionRow) => {
    unmatchTransaction({ id: transaction.uncategorizedTransactionId })
      .then(() => {
        AppToaster.show({
          message: 'The bank transaction has been unmatched.',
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
  // Handle uncategorize transaction.
  const handleUncategorizeTransaction = (
    transaction: AccountTransactionRow,
  ) => {
    uncategorizeTransaction(transaction.uncategorizedTransactionId)
      .then(() => {
        AppToaster.show({
          message: 'The bank transaction has been uncategorized.',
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
      tableName={TABLES.CASHFLOW_Transactions}
      columns={columns}
      data={cashflowTransactions}
      getRowId={getRowId}
      rowHeight={32}
      loading={isCashFlowTransactionsLoading}
      fetching={isCashFlowTransactionsFetching}
      emptyMessage={intl.get('cash_flow.account_transactions.no_results')}
      selection={{
        ids: selectedIds,
        getId: getBankTransactionId,
        onChange: (ids) =>
          dispatch(setCategorizedTransactionsSelected({ ids })),
      }}
      onRowClick={(transaction) =>
        handleCashFlowTransactionType(transaction, openDrawer)
      }
      renderMenu={(row) =>
        row.original.status === 'manual' ? null : (
          <ActionsMenu
            row={row}
            payload={{
              onUncategorize: handleUncategorizeTransaction,
              onUnmatch: handleUnmatchTransaction,
            }}
          />
        )
      }
    />
  );
}
