import { Intent } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import intl from 'react-intl-universal';
import {
  showBankTransactionError,
  useUnmatchBankTransaction,
} from '../transactionActions';
import { withBanking } from '../withBanking';
import { withBankingActions } from '../withBankingActions';
import { useAccountTransactionsAllContext } from './AccountTransactionsAllBoot';
import { useAccountTransactionsColumns, ActionsMenu } from './components';
import { BankFeedTable } from './components/BankFeedTable';
import { useAccountTransactionSelection } from './useAccountTransactionSelection';
import { handleCashFlowTransactionType } from './utils';
import type { AccountTransactionRow } from './components';
import type { WithBankingProps } from '../withBanking';
import type { WithBankingActionsProps } from '../withBankingActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import { AppToaster, FormattedMessage as T } from '@/components';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useUncategorizeTransaction } from '@/hooks/query';

interface AccountTransactionsDataTableProps
  extends Pick<WithDrawerActionsProps, 'openDrawer'>,
    Pick<WithBankingProps, 'categorizedTransactionsSelected'>,
    Pick<WithBankingActionsProps, 'setCategorizedTransactionsSelected'> {}

/**
 * Renders the account register with transaction details and bank feed actions.
 */
function AccountTransactionsDataTableInner({
  // #withDrawerActions
  openDrawer,

  // #withBanking
  categorizedTransactionsSelected,

  // #withBankingActions
  setCategorizedTransactionsSelected,
}: AccountTransactionsDataTableProps) {
  // Retrieve table columns.
  const columns = useAccountTransactionsColumns();

  // Retrieve list context.
  const {
    cashflowTransactions,
    isCashFlowTransactionsLoading,
    isCashFlowTransactionsFetching,
  } = useAccountTransactionsAllContext();

  const { mutateAsync: uncategorizeTransaction } = useUncategorizeTransaction();
  const { unmatch } = useUnmatchBankTransaction();
  const selection = useAccountTransactionSelection(
    cashflowTransactions,
    categorizedTransactionsSelected,
    setCategorizedTransactionsSelected,
  );

  /**
   * Opens the selected transaction's details from the clicked cell.
   */
  const handleCellClick = (transaction: AccountTransactionRow) => {
    handleCashFlowTransactionType(transaction, openDrawer);
  };

  /**
   * Removes the match for the selected feed entry.
   */
  const handleUnmatchTransaction = (transaction: AccountTransactionRow) => {
    if (transaction.uncategorizedTransactionId == null) return;
    unmatch(transaction.uncategorizedTransactionId);
  };

  /**
   * Restores the linked feed entries or reports why the posting is locked.
   */
  const handleUncategorizeTransaction = async (
    transaction: AccountTransactionRow,
  ) => {
    if (transaction.uncategorizedTransactionId == null) return;
    try {
      await uncategorizeTransaction(transaction.uncategorizedTransactionId);
      AppToaster.show({
        message: intl.get('cash_flow_transaction.uncategorized'),
        intent: Intent.SUCCESS,
      });
    } catch (error) {
      showBankTransactionError(error);
    }
  };

  /**
   * Shows a row menu only when a feed action is available.
   */
  const renderMenu = (row: { original: AccountTransactionRow }) => {
    const { status, uncategorizedTransactionId } = row.original;
    if (
      uncategorizedTransactionId == null ||
      (status !== 'categorized' && status !== 'matched')
    ) {
      return null;
    }
    return (
      <ActionsMenu
        row={row}
        payload={{
          onUncategorize: handleUncategorizeTransaction,
          onUnmatch: handleUnmatchTransaction,
        }}
      />
    );
  };

  return (
    <BankFeedTable<AccountTransactionRow>
      feed="all"
      columns={columns}
      data={cashflowTransactions}
      {...selection}
      loading={isCashFlowTransactionsLoading}
      fetching={isCashFlowTransactionsFetching}
      renderMenu={renderMenu}
      onTransactionClick={handleCellClick}
      noResults={<T id="cash_flow.account_transactions.no_results" />}
    />
  );
}

export const AccountTransactionsDataTable = FF.pipe(
  AccountTransactionsDataTableInner,
  withBanking(
    /**
     * Reads the source IDs selected for bulk uncategorization.
     */
    ({ categorizedTransactionsSelected }) => ({
      categorizedTransactionsSelected,
    }),
  ),
  withBankingActions,
  withDrawerActions,
);
