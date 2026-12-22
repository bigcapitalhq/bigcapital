import * as FF from 'fp-ts/function';
import React, { useEffect } from 'react';
import '@/style/pages/CashFlow/CashFlowAccounts/List.scss';
import { CashFlowAccountsActionsBar } from './CashFlowAccountsActionsBar';
import { CashFlowAccountsDataTable } from './CashFlowAccountsDataTable';
import { CashflowAccountsLoadingBar } from './CashFlowAccountsLoadingBar';
import { CashflowAccountsPlaidLink } from './CashflowAccountsPlaidLink';
import { CashFlowAccountsProvider } from './CashFlowAccountsProvider';
import type { WithCashflowAccountsProps } from '@/containers/CashFlow/AccountTransactions/withCashflowAccounts';
import type { WithCashflowAccountsTableActionsProps } from '@/containers/CashFlow/AccountTransactions/withCashflowAccountsTableActions';
import { DashboardPageContent } from '@/components';
import { withCashflowAccounts } from '@/containers/CashFlow/AccountTransactions/withCashflowAccounts';
import { withCashflowAccountsTableActions } from '@/containers/CashFlow/AccountTransactions/withCashflowAccountsTableActions';
import { CashFlowDrawers } from '@/containers/CashFlow/CashFlowDrawers';

interface CashFlowAccountsListInnerProps
  extends Pick<WithCashflowAccountsProps, 'cashflowAccountsTableState'>,
    Pick<
      WithCashflowAccountsTableActionsProps,
      'resetCashflowAccountsTableState'
    > {}

/**
 * Cashflow accounts list.
 */
function CashFlowAccountsListInner({
  // #withCashflowAccounts
  cashflowAccountsTableState,

  // #withCashflowAccountsTableActions
  resetCashflowAccountsTableState,
}: CashFlowAccountsListInnerProps) {
  // Resets the cashflow accounts table state.
  useEffect(
    () => () => {
      resetCashflowAccountsTableState();
    },
    [resetCashflowAccountsTableState],
  );

  return (
    <CashFlowAccountsProvider tableState={cashflowAccountsTableState}>
      <CashFlowDrawers />
      <CashFlowAccountsActionsBar
        searchKeyword={cashflowAccountsTableState.searchKeyword}
      />
      <CashflowAccountsLoadingBar />

      <DashboardPageContent>
        <CashFlowAccountsDataTable />
      </DashboardPageContent>

      <CashflowAccountsPlaidLink />
    </CashFlowAccountsProvider>
  );
}

export const CashFlowAccountsList = FF.pipe(
  CashFlowAccountsListInner,
  withCashflowAccountsTableActions,
  withCashflowAccounts(({ cashflowAccountsTableState }) => ({
    cashflowAccountsTableState,
  })),
);
