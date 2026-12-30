import React from 'react';
import type { Account, AccountTransactionsList } from '@bigcapital/sdk-ts';
import { DrawerHeaderContent, DrawerLoading } from '@/components';
import { useAccount, useAccountTransactionsInfinityQuery } from '@/hooks/query';
import { useFlattenInfinityPages } from '@/hooks/utils';

export interface AccountDetail extends Account {
  description?: string;
}

interface AccountDrawerContextValue {
  accountId: number | undefined;
  account: AccountDetail | undefined;
  transactions: AccountTransactionsList;
  transactionsQuery: ReturnType<typeof useAccountTransactionsInfinityQuery>;
}

const AccountDrawerContext =
  React.createContext<AccountDrawerContextValue | null>(null);

interface AccountDrawerProviderProps {
  accountId: number | undefined;
  name: string;
  children?: React.ReactNode;
}

/**
 * Account drawer provider.
 */
function AccountDrawerProvider({
  accountId,
  name,
  children,
}: AccountDrawerProviderProps) {
  // Fetches the specific account details.
  const { data, isLoading: isAccountLoading } = useAccount(accountId, {
    enabled: !!accountId,
  });
  const account = data as AccountDetail | undefined;

  // Load the specific account transactions.
  const transactionsQuery = useAccountTransactionsInfinityQuery(accountId);
  const transactions = useFlattenInfinityPages(transactionsQuery.data);

  // Drawer title.
  const drawerTitle = `${account?.name ?? ''} ${account?.code ?? ''}`.trim();

  // Provider.
  const provider: AccountDrawerContextValue = {
    accountId,
    account,
    transactions,
    transactionsQuery,
  };

  return (
    <DrawerLoading
      loading={isAccountLoading || transactionsQuery.isLoading}
      mount={false}
    >
      <DrawerHeaderContent name={name} title={drawerTitle} />
      <AccountDrawerContext.Provider value={provider}>
        {children}
      </AccountDrawerContext.Provider>
    </DrawerLoading>
  );
}

/** Reads the account details and paginated transactions for this drawer. */
const useAccountDrawerContext = () => {
  const ctx = React.useContext(AccountDrawerContext);
  if (!ctx)
    throw new Error(
      'useAccountDrawerContext must be used within AccountDrawerProvider',
    );
  return ctx;
};

export { AccountDrawerProvider, useAccountDrawerContext };
