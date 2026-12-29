import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import { withBankingActions } from '../../withBankingActions';
import { ExcludedTransactionsTable } from '../ExcludedTransactions/ExcludedTransactionsTable';
import { ExcludedBankTransactionsTableBoot } from '../ExcludedTransactions/ExcludedTransactionsTableBoot';
import type { WithBankingActionsProps } from '../../withBankingActions';

interface AccountExcludedTransactionsProps
  extends Pick<WithBankingActionsProps, 'resetExcludedTransactionsSelected'> {}

/**
 * Supplies the excluded feed and clears its selection on leaving the tab.
 */
function AccountExcludedTransactionsRoot({
  // #withBankingActions
  resetExcludedTransactionsSelected,
}: AccountExcludedTransactionsProps) {
  useEffect(
    /**
     * Clears pending bulk restores when leaving this feed.
     */
    () => () => {
      resetExcludedTransactionsSelected();
    },
    [resetExcludedTransactionsSelected],
  );

  return (
    <ExcludedBankTransactionsTableBoot>
      <ExcludedTransactionsTable />
    </ExcludedBankTransactionsTableBoot>
  );
}

export const AccountExcludedTransactions = FF.pipe(
  AccountExcludedTransactionsRoot,
  withBankingActions,
);
