import { Intent } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import { withBanking } from '../../withBanking';
import { withBankingActions } from '../../withBankingActions';
import { useAccountUncategorizedTransactionsContext } from '../AllTransactionsUncategorizedBoot';
import { BankFeedTable } from '../components/BankFeedTable';
import { useBankFeedSelection } from '../components/useBankFeedSelection';
import { ActionsMenu } from './components';
import { useAccountUncategorizedTransactionsColumns } from './hooks';
import type { UncategorizedTransactionRow } from './hooks';
import type { WithBankingProps } from '../../withBanking';
import type { WithBankingActionsProps } from '../../withBankingActions';
import { AppToaster } from '@/components';
import { getRowId } from '@/components/Datatable/blueprintTable';
import { useExcludeUncategorizedTransaction } from '@/hooks/query/banking';

interface AccountTransactionsDataTableProps
  extends Pick<
      WithBankingProps,
      'uncategorizedTransationsIdsSelected' | 'enableMultipleCategorization'
    >,
    Pick<
      WithBankingActionsProps,
      | 'setUncategorizedTransactionsSelected'
      | 'addTransactionsToCategorizeSelected'
      | 'setTransactionsToCategorizeSelected'
    > {}

/**
 * Renders the uncategorized bank feed with independent exclusion and categorization selections.
 */
function AccountTransactionsDataTable({
  // #withBanking
  enableMultipleCategorization,
  uncategorizedTransationsIdsSelected: selectedIds,

  // #withBankingActions
  setUncategorizedTransactionsSelected,
  addTransactionsToCategorizeSelected,
  setTransactionsToCategorizeSelected,
}: AccountTransactionsDataTableProps) {
  // Keep column widths stable when the categorization panel opens.
  const columns = useAccountUncategorizedTransactionsColumns();

  // Retrieve list context.
  const {
    uncategorizedTransactions: data,
    isUncategorizedTransactionsLoading: loading,
    isUncategorizedTransactionFetching: fetching,
  } = useAccountUncategorizedTransactionsContext();

  const { mutateAsync: excludeTransaction } =
    useExcludeUncategorizedTransaction();

  // Handle table selection changes separately from the categorization checkboxes.
  const selection = useBankFeedSelection(
    data,
    selectedIds,
    setUncategorizedTransactionsSelected,
  );

  /**
   * Handles the Categorize menu action for a single transaction.
   */
  const handleCategorize = (transaction: UncategorizedTransactionRow) => {
    setTransactionsToCategorizeSelected([transaction.id]);
  };

  /**
   * Adds the clicked row to multi-select or opens its single transaction form.
   */
  const handleTransactionClick = (transaction: UncategorizedTransactionRow) => {
    if (enableMultipleCategorization) {
      addTransactionsToCategorizeSelected(transaction.id);
    } else {
      handleCategorize(transaction);
    }
  };

  /**
   * Excludes a transaction and reports the result to the user.
   */
  const handleExcludeTransaction = async (
    transaction: UncategorizedTransactionRow,
  ) => {
    try {
      await excludeTransaction(transaction.id);
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: 'The bank transaction has been excluded successfully.',
      });
    } catch {
      AppToaster.show({
        intent: Intent.DANGER,
        message: 'Something went wrong.',
      });
    }
  };

  const actions = {
    onExclude: handleExcludeTransaction,
    onCategorize: handleCategorize,
  };

  /**
   * Provides the actions for the right-clicked transaction.
   */
  const renderMenu = (row: { original: UncategorizedTransactionRow }) => (
    <ActionsMenu row={row} payload={actions} />
  );

  return (
    <BankFeedTable<UncategorizedTransactionRow>
      feed="uncategorized"
      columns={columns}
      data={data}
      getRowId={getRowId}
      loading={loading}
      fetching={fetching}
      columnVisibility={{ categorize_include: enableMultipleCategorization }}
      {...selection}
      onTransactionClick={handleTransactionClick}
      renderMenu={renderMenu}
      noResults="There are no uncategorized transactions in the current account."
    />
  );
}

export const AccountTransactionsUncategorizedTable = FF.pipe(
  AccountTransactionsDataTable,
  withBanking(
    /**
     * Reads the two independent selection modes for this table.
     */
    ({
      uncategorizedTransationsIdsSelected,
      enableMultipleCategorization,
    }) => ({
      uncategorizedTransationsIdsSelected,
      enableMultipleCategorization,
    }),
  ),
  withBankingActions,
);
