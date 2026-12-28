import React, { createContext } from 'react';
import type {
  AccountsList,
  ResourceMetaResponse,
  ResourceViewResponse,
  GetAccountsQuery,
} from '@bigcapital/sdk-ts';
import type { SettingsGroup } from '@bigcapital/sdk-ts';
import { DashboardInsider } from '@/components';
import {
  useResourceViews,
  useResourceMeta,
  useAccounts,
  useSettingsAccounts,
} from '@/hooks/query';
import { getFieldsFromResourceMeta } from '@/utils';

type AccountsChartContextValue = {
  accounts: AccountsList | undefined;
  resourceMeta: ResourceMetaResponse | undefined;
  resourceViews: ResourceViewResponse | undefined;
  fields: any[];
  isAccountsLoading: boolean;
  isAccountsFetching: boolean;
  isResourceMetaFetching: boolean;
  isResourceMetaLoading: boolean;
  isViewsLoading: boolean;
  accountsSettings: SettingsGroup | undefined;
  searchKeyword: string;
  setSearchKeyword: (keyword: string) => void;
  isFiltered: boolean;
};

const AccountsChartContext = createContext<
  AccountsChartContextValue | undefined
>(undefined);

type AccountsChartProviderProps = {
  query?: GetAccountsQuery;
  hasFilters?: boolean;
  children?: React.ReactNode;
};

/**
 * Loads the chart for the current filters and Quick find keyword. Only mark
 * results as filtered once the new query has replaced the previous rows.
 */
function AccountsChartProvider({
  query,
  hasFilters,
  ...props
}: AccountsChartProviderProps) {
  const [searchKeyword, setSearchKeyword] = React.useState('');

  // Fetch accounts resource views and fields.
  const { data: resourceViews, isLoading: isViewsLoading } =
    useResourceViews('accounts');

  // Accounts settings.
  const { data: accountsSettings } = useSettingsAccounts();

  // Fetch the accounts resource fields.
  const {
    data: resourceMeta,
    isLoading: isResourceMetaLoading,
    isFetching: isResourceMetaFetching,
  } = useResourceMeta('accounts');

  // Fetch accounts list according to the given custom view id.
  const {
    data: accounts,
    isFetching: isAccountsFetching,
    isLoading: isAccountsLoading,
    isPlaceholderData,
  } = useAccounts(
    { ...query, searchKeyword: searchKeyword || undefined },
    { placeholderData: (previousData) => previousData },
  );

  // Provider payload.
  const provider: AccountsChartContextValue = {
    accounts,

    resourceMeta,
    resourceViews,

    fields: resourceMeta ? getFieldsFromResourceMeta(resourceMeta.fields) : [],

    isAccountsLoading,
    isAccountsFetching,
    isResourceMetaFetching,
    isResourceMetaLoading,
    isViewsLoading,

    accountsSettings,
    searchKeyword,
    setSearchKeyword,
    isFiltered: Boolean(searchKeyword || hasFilters) && !isPlaceholderData,
  };

  return (
    <DashboardInsider
      loading={isViewsLoading || isResourceMetaLoading}
      name={'accounts-chart'}
    >
      <AccountsChartContext.Provider value={provider} {...props} />
    </DashboardInsider>
  );
}

/**
 * Returns the current chart results, filter state and search controls.
 */
const useAccountsChartContext = (): AccountsChartContextValue => {
  const ctx = React.useContext(AccountsChartContext);
  if (!ctx) {
    throw new Error(
      'useAccountsChartContext must be used within an AccountsChartProvider',
    );
  }
  return ctx;
};

export { AccountsChartProvider, useAccountsChartContext };
