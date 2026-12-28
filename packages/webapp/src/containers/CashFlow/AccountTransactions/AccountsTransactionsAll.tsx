import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import styled from 'styled-components';
import { withBankingActions } from '../withBankingActions';
import { AccountTransactionsAllProvider } from './AccountTransactionsAllBoot';
import { AccountTransactionsDataTable } from './AccountTransactionsDataTable';
import type { WithBankingActionsProps } from '../withBankingActions';

const Box = styled.div`
  margin: 30px 15px;
`;

interface AccountTransactionsAllProps
  extends Pick<
    WithBankingActionsProps,
    'resetCategorizedTransactionsSelected'
  > {}

/**
 * Displays the account register and clears its bulk selection when leaving the tab.
 */
function AccountTransactionsAllRoot({
  resetCategorizedTransactionsSelected,
}: AccountTransactionsAllProps) {
  useEffect(
    /**
     * Clears the toolbar selection when the register unmounts.
     */
    () => () => {
      resetCategorizedTransactionsSelected();
    },
    [resetCategorizedTransactionsSelected],
  );

  return (
    <Box>
      <AccountTransactionsAllProvider>
        <AccountTransactionsDataTable />
      </AccountTransactionsAllProvider>
    </Box>
  );
}

export const AccountTransactionsAll = FF.pipe(
  AccountTransactionsAllRoot,
  withBankingActions,
);
