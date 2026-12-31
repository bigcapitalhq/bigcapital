import { keepPreviousData } from '@tanstack/react-query';
import React, { createContext, useContext, useMemo } from 'react';
import { transformFilterFormToQuery } from '../common';
import { FinancialReportPage } from '../FinancialReportPage';
import type { CustomerBalanceTableQuery } from '@bigcapital/sdk-ts';
import { useCustomerBalanceSummaryReport } from '@/hooks/query';

type UseCustomerBalanceSummaryResult = ReturnType<
  typeof useCustomerBalanceSummaryReport
>;

type CustomersBalanceSummaryContextValue = {
  customerBalanceSummary: UseCustomerBalanceSummaryResult['data'];
  isCustomersBalanceFetching: boolean;
  isCustomersBalanceLoading: boolean;
  refetch: UseCustomerBalanceSummaryResult['refetch'];
  httpQuery: CustomerBalanceTableQuery;
};

type CustomersBalanceSummaryProviderProps = {
  filter: Record<string, unknown>;
  children?: React.ReactNode;
};

const CustomersBalanceSummaryContext = createContext<
  CustomersBalanceSummaryContextValue | undefined
>(undefined);

/**
 * Customers balance summary provider.
 */
function CustomersBalanceSummaryProvider({
  filter,
  ...props
}: CustomersBalanceSummaryProviderProps) {
  const httpQuery = useMemo<CustomerBalanceTableQuery>(
    /** Converts the selected filters once for the report and its exports. */
    () => transformFilterFormToQuery(filter),
    [filter],
  );

  const {
    data: customerBalanceSummary,
    isLoading: isCustomersBalanceLoading,
    isFetching: isCustomersBalanceFetching,
    refetch,
  } = useCustomerBalanceSummaryReport(httpQuery, {
    placeholderData: keepPreviousData,
  });

  const provider: CustomersBalanceSummaryContextValue = {
    customerBalanceSummary,
    isCustomersBalanceFetching,
    isCustomersBalanceLoading,
    refetch,
    httpQuery,
  };
  return (
    <FinancialReportPage name={'customers-balance-summary'}>
      <CustomersBalanceSummaryContext.Provider value={provider} {...props} />
    </FinancialReportPage>
  );
}

/** Reads the customer balance report and its active filters. */
const useCustomersBalanceSummaryContext =
  (): CustomersBalanceSummaryContextValue => {
    const ctx = useContext(CustomersBalanceSummaryContext);
    if (!ctx) {
      throw new Error(
        'useCustomersBalanceSummaryContext must be used within a CustomersBalanceSummaryProvider',
      );
    }
    return ctx;
  };

export { CustomersBalanceSummaryProvider, useCustomersBalanceSummaryContext };
