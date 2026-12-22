import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import '@/style/pages/Accounts/List.scss';
import { AccountsActionsBar } from './AccountsActionsBar';
import { AccountsChartDialogs } from './AccountsChartDialogs';
import { AccountsChartDrawers } from './AccountsChartDrawers';
import { AccountsChartProvider } from './AccountsChartProvider';
import { AccountsDataTable } from './AccountsDataTable';
import { transformAccountsStateToQuery } from './utils';
import { withAccountsTableActions } from './withAccountsTableActions';
import type { WithAccountsTableActionsProps } from './withAccountsTableActions';
import type { WithAccountsProps } from '@/containers/Accounts/withAccounts';
import { DashboardPageContent, DashboardContentTable } from '@/components';
import { withAccounts } from '@/containers/Accounts/withAccounts';

interface AccountsChartInnerProps {
  accountsTableState: WithAccountsProps['accountsTableState'];
  resetAccountsTableState: WithAccountsTableActionsProps['resetAccountsTableState'];
  resetAccountsSelectedRows: WithAccountsTableActionsProps['resetAccountsSelectedRows'];
}

/**
 * Supplies the current chart query and identifies active filters before
 * the table state is serialized for the API.
 */
function AccountsChartInner({
  accountsTableState,
  resetAccountsTableState,
  resetAccountsSelectedRows,
}: AccountsChartInnerProps) {
  const { filterRoles, viewSlug, inactiveMode } = accountsTableState;
  // Resets the accounts table state and selected rows once the page unmount.
  useEffect(
    () => () => {
      resetAccountsTableState();
      resetAccountsSelectedRows();
    },
    [resetAccountsSelectedRows, resetAccountsTableState],
  );

  return (
    <AccountsChartProvider
      query={transformAccountsStateToQuery(accountsTableState)}
      hasFilters={Boolean(filterRoles?.length || viewSlug || inactiveMode)}
    >
      <AccountsActionsBar />
      <AccountsChartDrawers />
      <AccountsChartDialogs />

      <DashboardPageContent>
        <DashboardContentTable>
          <AccountsDataTable />
        </DashboardContentTable>
      </DashboardPageContent>
    </AccountsChartProvider>
  );
}

export const AccountsChart = FF.pipe(
  AccountsChartInner,
  withAccountsTableActions,
  withAccounts(({ accountsTableState }) => ({
    accountsTableState,
  })),
);
