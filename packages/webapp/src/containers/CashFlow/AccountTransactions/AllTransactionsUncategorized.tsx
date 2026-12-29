import * as FF from 'fp-ts/function';
import { useEffect, lazy } from 'react';
import styled from 'styled-components';
import { withBankingActions } from '../withBankingActions';
import { useAccountTransactionTab } from './AccountTransactionsProvider';
import { AccountTransactionsUncategorizeFilter } from './AccountTransactionsUncategorizeFilter';
import type { WithBankingActionsProps } from '../withBankingActions';
import type { ComponentType } from 'react';

const Box = styled.div`
  margin: 30px 15px;
`;

interface AllTransactionsUncategorizedProps
  extends Pick<WithBankingActionsProps, 'closeMatchingTransactionAside'> {}

/**
 * Keeps the filter buttons and the displayed bank feed in sync with navigation.
 */
function AllTransactionsUncategorizedRoot({
  // #withBankingActions
  closeMatchingTransactionAside,
}: AllTransactionsUncategorizedProps) {
  const [activeFilter, handleFilterChange] = useAccountTransactionTab(
    'uncategorizedFilter',
  );

  // Close the match aside once leaving the page.
  useEffect(
    () => () => {
      closeMatchingTransactionAside();
    },
    [closeMatchingTransactionAside],
  );

  return (
    <Box>
      <AccountTransactionsUncategorizeFilter
        activeFilter={activeFilter}
        onChange={handleFilterChange}
      />
      <AccountTransactionsSwitcher activeFilter={activeFilter} />
    </Box>
  );
}

const AccountExcludedTransactins = lazy(
  () =>
    import('./UncategorizedTransactions/AccountExcludedTransactions').then(
      (module) => ({ default: module.AccountExcludedTransactions }),
    ) as Promise<{ default: ComponentType }>,
);
const AccountRecognizedTransactions = lazy(
  () =>
    import('./UncategorizedTransactions/AccountRecgonizedTranasctions').then(
      (module) => ({ default: module.AccountRecognizedTransactions }),
    ) as Promise<{ default: ComponentType }>,
);
const AccountUncategorizedTransactions = lazy(
  () =>
    import(
      './UncategorizedTransactions/AccountUncategorizedTransactionsAll'
    ).then((module) => ({
      default: module.AccountUncategorizedTransactionsAll,
    })) as Promise<{ default: ComponentType }>,
);
const PendingTransactions = lazy(
  () =>
    import('./PendingTransactions/PendingTransactions').then((module) => ({
      default: module.PendingTransactions,
    })) as Promise<{ default: ComponentType }>,
);

interface AccountTransactionsSwitcherProps {
  activeFilter: string;
}

/**
 * Switches between the account transactions tables.
 */
function AccountTransactionsSwitcher({
  activeFilter,
}: AccountTransactionsSwitcherProps) {
  switch (activeFilter) {
    case 'excluded':
      return <AccountExcludedTransactins />;
    case 'recognized':
      return <AccountRecognizedTransactions />;
    case 'all':
    default:
      return <AccountUncategorizedTransactions />;
    case 'pending':
      return <PendingTransactions />;
  }
}

export const AllTransactionsUncategorized = FF.pipe(
  AllTransactionsUncategorizedRoot,
  withBankingActions,
);
