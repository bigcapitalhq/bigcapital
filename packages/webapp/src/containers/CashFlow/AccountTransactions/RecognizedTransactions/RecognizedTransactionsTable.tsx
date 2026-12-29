import { Intent, Text } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import { withBankingActions } from '../../withBankingActions';
import { BankFeedTable } from '../components/BankFeedTable';
import { ActionsMenu } from './_components';
import { useRecognizedTransactionsColumns } from './_utils';
import styles from './RecognizedTransactionsTable.module.scss';
import { useRecognizedTransactionsBoot } from './RecognizedTransactionsTableBoot';
import type { RecognizedTransactionRow } from './_utils';
import type { WithBankingActionsProps } from '../../withBankingActions';
import { AppToaster, Stack } from '@/components';
import { useExcludeUncategorizedTransaction } from '@/hooks/query/banking';

interface RecognizedTransactionsTableProps
  extends Pick<
    WithBankingActionsProps,
    'setTransactionsToCategorizeSelected'
  > {}

/**
 * Renders the recognized account transactions datatable.
 */
function RecognizedTransactionsTableRoot({
  // #withBankingActions
  setTransactionsToCategorizeSelected,
}: RecognizedTransactionsTableProps) {
  const { mutateAsync: excludeBankTransaction } =
    useExcludeUncategorizedTransaction();

  const {
    recognizedTransactions,
    isRecognizedTransactionsLoading,
    isRecognizedTransactionsFetching,
  } = useRecognizedTransactionsBoot();

  // Retrieve table columns.
  const columns = useRecognizedTransactionsColumns();

  /**
   * Handles a cell click or the Categorize menu action using the source transaction.
   */
  const handleCategorizeClick = (transaction: RecognizedTransactionRow) => {
    setTransactionsToCategorizeSelected([
      transaction.uncategorizedTransactionId,
    ]);
  };

  /**
   * Excludes the recognized transaction and reports the outcome.
   */
  const handleExcludeClick = async (transaction: RecognizedTransactionRow) => {
    try {
      await excludeBankTransaction(transaction.uncategorizedTransactionId);
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: 'The bank transaction has been excluded.',
      });
    } catch {
      AppToaster.show({
        intent: Intent.DANGER,
        message: 'Something went wrong.',
      });
    }
  };

  /**
   * Offers categorization and exclusion for the targeted rule match.
   */
  const renderMenu = (row: { original: RecognizedTransactionRow }) => (
    <ActionsMenu
      row={row}
      payload={{
        onExclude: handleExcludeClick,
        onCategorize: handleCategorizeClick,
      }}
    />
  );

  return (
    <BankFeedTable<RecognizedTransactionRow>
      feed="recognized"
      columns={columns}
      data={recognizedTransactions}
      getRowId={getRecognizedRowId}
      loading={isRecognizedTransactionsLoading}
      fetching={isRecognizedTransactionsFetching}
      onTransactionClick={handleCategorizeClick}
      renderMenu={renderMenu}
      noResults={<RecognizedTransactionsTableNoResults />}
    />
  );
}

/**
 * Keys each recognition by its source bank transaction, independently of the rule.
 */
function getRecognizedRowId(transaction: RecognizedTransactionRow) {
  return String(transaction.uncategorizedTransactionId);
}

export const RecognizedTransactionsTable = FF.pipe(
  RecognizedTransactionsTableRoot,
  withBankingActions,
);

/**
 * Explains how bank rules determine which transactions appear here.
 */
function RecognizedTransactionsTableNoResults() {
  return (
    <Stack spacing={12} className={styles.emptyState}>
      <Text>
        There are no Recognized transactions due to one of the following
        reasons:
      </Text>

      <ul>
        <li>
          Transaction Rules have not yet been created. Transactions are
          recognized based on the rule criteria.
        </li>

        <li>
          The transactions in your bank do not satisfy the criteria in any of
          your transaction rule(s).
        </li>
      </ul>
    </Stack>
  );
}
