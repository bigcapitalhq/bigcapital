import { Spinner } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React, { Suspense, lazy } from 'react';
import { Redirect } from 'react-router-dom';
import { withBanking } from '../withBanking';
import { AccountTransactionsActionsBar } from './AccountTransactionsActionsBar';
import { AccountTransactionsAside } from './AccountTransactionsAside';
import { AccountTransactionsDetailsBar } from './AccountTransactionsDetailsBar';
import { AccountTransactionsFilterTabs } from './AccountTransactionsFilterTabs';
import {
  AccountTransactionsProvider,
  useAccountTransactionsContext,
} from './AccountTransactionsProvider';
import { AccountTransactionsLoadingBar } from './components';
import { BankFeedBulkActionsProvider } from './components/BankFeedBulkAction';
import type { WithBankingProps } from '../withBanking';
import { DashboardPageContent } from '@/components';
import { AppContentShell } from '@/components/AppShell';
import { DRAWERS } from '@/constants/drawers';
import { BankStatementOCRImport } from '@/containers/Banking/BankStatementOCRImport/BankStatementOCRImport';
import { CashFlowDrawers } from '@/containers/CashFlow/CashFlowDrawers';

interface AccountTransactionsListRootProps
  extends Pick<WithBankingProps, 'openMatchingTransactionAside'> {}

/**
 * Account transactions list.
 */
function AccountTransactionsListRoot({
  // #withBanking
  openMatchingTransactionAside,
}: AccountTransactionsListRootProps) {
  return (
    <AccountTransactionsProvider>
      <CashFlowDrawers />
      <BankStatementOCRImport name={DRAWERS.BANK_STATEMENT_IMPORT} />

      <AppContentShell hideAside={!openMatchingTransactionAside}>
        <BankFeedBulkActionsProvider>
          <AccountTransactionsMain />
        </BankFeedBulkActionsProvider>
        <AccountTransactionsAside />
      </AppContentShell>
    </AccountTransactionsProvider>
  );
}

/**
 * Hosts the account toolbar and the active table in the same scrolling pane.
 */
function AccountTransactionsMain() {
  return (
    <AppContentShell.Main>
      <AccountTransactionsActionsBar />
      <AccountTransactionsLoadingBar />
      <AccountTransactionsDetailsBar />

      <DashboardPageContent>
        <AccountTransactionsFilterTabs />

        <Suspense fallback={<Spinner size={30} />}>
          <AccountTransactionsContent />
        </Suspense>
      </DashboardPageContent>
    </AppContentShell.Main>
  );
}

export const AccountTransactionsList = FF.pipe(
  AccountTransactionsListRoot,
  withBanking(
    ({ selectedUncategorizedTransactionId, openMatchingTransactionAside }) => ({
      selectedUncategorizedTransactionId,
      openMatchingTransactionAside,
    }),
  ),
);

const AccountsTransactionsAll = lazy(() =>
  import('./AccountsTransactionsAll').then((m) => ({
    default: m.AccountTransactionsAll,
  })),
);
const AccountsTransactionsUncategorized = lazy(() =>
  import('./AllTransactionsUncategorized').then((m) => ({
    default: m.AllTransactionsUncategorized,
  })),
);

/**
 * Starts a fresh feed and selection when switching bank accounts.
 */
function AccountTransactionsContent() {
  const { accountId, filterTab } = useAccountTransactionsContext();

  if (filterTab === 'reconciliation') {
    return <Redirect to={`/bank-accounts/${accountId}/reconciliations`} />;
  }
  return filterTab === 'uncategorized' ? (
    <AccountsTransactionsUncategorized key={accountId} />
  ) : (
    <AccountsTransactionsAll key={accountId} />
  );
}
