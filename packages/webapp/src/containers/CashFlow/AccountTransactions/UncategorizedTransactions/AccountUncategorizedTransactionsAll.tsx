import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import {
  WithBankingActionsProps,
  withBankingActions,
} from '../../withBankingActions';
import { AccountUncategorizedTransactionsBoot } from '../AllTransactionsUncategorizedBoot';
import { AccountTransactionsUncategorizedTable } from './AccountTransactionsUncategorizedTable';

interface AccountUncategorizedTransactionsAllRootProps
  extends WithBankingActionsProps {}

/**
 * Displays the full uncategorized feed in a card that fills the remaining page.
 */
function AccountUncategorizedTransactionsAllRoot({
  resetUncategorizedTransactionsSelected,
}: AccountUncategorizedTransactionsAllRootProps) {
  useEffect(
    /**
     * Clears the selection when the user leaves this feed.
     */
    () => () => {
      resetUncategorizedTransactionsSelected();
    },
    [resetUncategorizedTransactionsSelected],
  );

  return (
    <AccountUncategorizedTransactionsBoot>
      <AccountTransactionsUncategorizedTable />
    </AccountUncategorizedTransactionsBoot>
  );
}

export const AccountUncategorizedTransactionsAll = FF.pipe(
  AccountUncategorizedTransactionsAllRoot,
  withBankingActions,
);
