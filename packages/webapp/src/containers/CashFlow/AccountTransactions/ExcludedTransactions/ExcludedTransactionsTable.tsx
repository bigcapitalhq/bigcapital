import { Intent } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import { withBanking } from '../../withBanking';
import { withBankingActions } from '../../withBankingActions';
import { BankFeedTable } from '../components/BankFeedTable';
import { useBankFeedSelection } from '../components/useBankFeedSelection';
import { ActionsMenu } from './_components';
import { useExcludedTransactionsColumns } from './_utils';
import { useExcludedTransactionsBoot } from './ExcludedTransactionsTableBoot';
import type { ExcludedTransactionRow } from './_utils';
import type { WithBankingProps } from '../../withBanking';
import type { WithBankingActionsProps } from '../../withBankingActions';
import { AppToaster } from '@/components';
import { getRowId } from '@/components/Datatable/blueprintTable';
import { useUnexcludeUncategorizedTransaction } from '@/hooks/query/banking';

interface ExcludeTransactionsTableProps
  extends Pick<WithBankingProps, 'excludedTransactionsIdsSelected'>,
    Pick<WithBankingActionsProps, 'setExcludedTransactionsSelected'> {}

/**
 * Renders the excluded account transactions datatable.
 */
function ExcludedTransactionsTableRoot({
  // #withBanking
  excludedTransactionsIdsSelected,
  // #withBankingActions
  setExcludedTransactionsSelected,
}: ExcludeTransactionsTableProps) {
  const {
    excludedBankTransactions,
    isExcludedTransactionsLoading,
    isExcludedTransactionsFetching,
  } = useExcludedTransactionsBoot();
  const { mutateAsync: unexcludeBankTransaction } =
    useUnexcludeUncategorizedTransaction();

  // Retrieve table columns.
  const columns = useExcludedTransactionsColumns();

  // Handle selected rows for bulk restore without assigning a cell click action.
  const selection = useBankFeedSelection(
    excludedBankTransactions,
    excludedTransactionsIdsSelected,
    setExcludedTransactionsSelected,
  );

  /**
   * Restores an excluded transaction and reports the outcome.
   */
  const handleRestoreClick = async (transaction: ExcludedTransactionRow) => {
    if (transaction.id == null) return;
    try {
      await unexcludeBankTransaction(transaction.id);
      AppToaster.show({
        message: 'The excluded bank transaction has been restored.',
        intent: Intent.SUCCESS,
      });
    } catch {
      AppToaster.show({
        message: 'Something went wrong.',
        intent: Intent.DANGER,
      });
    }
  };

  /**
   * Offers Restore for the targeted excluded transaction.
   */
  const renderMenu = (row: { original: ExcludedTransactionRow }) => (
    <ActionsMenu row={row} payload={{ onRestore: handleRestoreClick }} />
  );

  return (
    <BankFeedTable<ExcludedTransactionRow>
      feed="excluded"
      columns={columns}
      data={excludedBankTransactions}
      getRowId={getRowId}
      loading={isExcludedTransactionsLoading}
      fetching={isExcludedTransactionsFetching}
      {...selection}
      renderMenu={renderMenu}
      noResults="There are no excluded bank transactions."
    />
  );
}

export const ExcludedTransactionsTable = FF.pipe(
  ExcludedTransactionsTableRoot,
  withBanking(
    /**
     * Reads the selection used by the Unexclude toolbar action.
     */
    ({ excludedTransactionsIdsSelected }) => ({
      excludedTransactionsIdsSelected,
    }),
  ),
  withBankingActions,
);
