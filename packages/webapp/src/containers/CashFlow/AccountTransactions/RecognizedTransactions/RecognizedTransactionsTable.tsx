import { Intent, Text } from '@blueprintjs/core';
import { BankAccountDataTable } from '../components/BankAccountDataTable';
import { ActionsMenu } from './_components';
import { useRecognizedTransactionsColumns } from './_utils';
import styles from './RecognizedTransactionsTable.module.scss';
import { useRecognizedTransactionsBoot } from './RecognizedTransactionsTableBoot';
import type { RecognizedTransactionRow } from './_utils';
import { AppToaster, Stack } from '@/components';
import { TABLES } from '@/constants/tables';
import { useExcludeUncategorizedTransaction } from '@/hooks/query/banking';
import { useSetTransactionsToCategorizeSelected } from '@/hooks/state/banking';

export function RecognizedTransactionsTable() {
  const setTransactionsToCategorizeSelected =
    useSetTransactionsToCategorizeSelected();
  const { mutateAsync: excludeBankTransaction } =
    useExcludeUncategorizedTransaction();
  const {
    recognizedTransactions,
    isRecognizedTransactionsLoading,
    isRecognizedTransactionsFetching,
  } = useRecognizedTransactionsBoot();
  const columns = useRecognizedTransactionsColumns(recognizedTransactions);

  const handleExcludeClick = (transaction: RecognizedTransactionRow) => {
    excludeBankTransaction(transaction.uncategorizedTransactionId)
      .then(() => {
        AppToaster.show({
          intent: Intent.SUCCESS,
          message: 'The bank transaction has been excluded.',
        });
      })
      .catch(() => {
        AppToaster.show({
          intent: Intent.DANGER,
          message: 'Something went wrong.',
        });
      });
  };

  // Handles categorize button click.
  const handleCategorizeClick = (transaction: RecognizedTransactionRow) => {
    setTransactionsToCategorizeSelected([
      transaction.uncategorizedTransactionId,
    ]);
  };

  return (
    <BankAccountDataTable
      tableName={TABLES.UNCATEGORIZED_ACCOUNT_TRANSACTIONS}
      columns={columns}
      data={recognizedTransactions}
      getRowId={(row) => String(row.uncategorizedTransactionId)}
      rowHeight={40}
      loading={isRecognizedTransactionsLoading}
      fetching={isRecognizedTransactionsFetching}
      emptyMessage={<RecognizedTransactionsTableNoResults />}
      onRowClick={handleCategorizeClick}
      renderMenu={(row) => (
        <ActionsMenu
          row={row}
          payload={{
            onExclude: handleExcludeClick,
            onCategorize: handleCategorizeClick,
          }}
        />
      )}
    />
  );
}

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
