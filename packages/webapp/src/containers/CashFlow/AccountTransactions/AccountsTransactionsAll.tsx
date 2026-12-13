import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import styled from 'styled-components';
import { withBankingActions } from '../withBankingActions';
import { AccountTransactionsAllProvider } from './AccountTransactionsAllBoot';
import { AccountTransactionsDataTable } from './AccountTransactionsDataTable';
import { AccountTransactionsCard } from './UncategorizedTransactions/AccountTransactionsCard';
import type { WithBankingActionsProps } from '../withBankingActions';

const Box = styled.div`
  margin: 30px 15px;
`;

interface AccountTransactionsAllProps
  extends Pick<
    WithBankingActionsProps,
    'resetCategorizedTransactionsSelected'
  > {}

function AccountTransactionsAllRoot({
  resetCategorizedTransactionsSelected,
}: AccountTransactionsAllProps) {
  useEffect(
    () => () => {
      resetCategorizedTransactionsSelected();
    },
    [resetCategorizedTransactionsSelected],
  );

  return (
    <AccountTransactionsAllProvider>
      <Box>
        <AccountTransactionsCard>
          <AccountTransactionsDataTable />
        </AccountTransactionsCard>
      </Box>
    </AccountTransactionsAllProvider>
  );
}

export const AccountTransactionsAll = FF.pipe(
  AccountTransactionsAllRoot,
  withBankingActions,
);
