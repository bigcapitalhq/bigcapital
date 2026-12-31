import { keepPreviousData } from '@tanstack/react-query';
import React, { createContext, useContext, useMemo } from 'react';
import { transformFilterFormToQuery } from '../common';
import { FinancialReportPage } from '../FinancialReportPage';
import type { VendorBalanceTableQuery } from '@bigcapital/sdk-ts';
import { useVendorsBalanceSummaryReport } from '@/hooks/query';

type UseVendorsBalanceSummaryResult = ReturnType<
  typeof useVendorsBalanceSummaryReport
>;

interface VendorsBalanceSummaryContextValue {
  vendorBalanceSummary: UseVendorsBalanceSummaryResult['data'];
  isVendorsBalanceLoading: boolean;
  isVendorsBalanceFetching: boolean;
  refetch: UseVendorsBalanceSummaryResult['refetch'];
  httpQuery: VendorBalanceTableQuery;
}

interface VendorsBalanceSummaryProviderProps {
  filter: Record<string, unknown>;
}

const VendorsBalanceSummaryContext = createContext<
  VendorsBalanceSummaryContextValue | undefined
>(undefined);

/**
 * Vendors balance summary provider.
 */
function VendorsBalanceSummaryProvider({
  filter,
  ...props
}: VendorsBalanceSummaryProviderProps & { children?: React.ReactNode }) {
  const httpQuery = useMemo<VendorBalanceTableQuery>(
    /** Converts the selected filters once for the report and its exports. */
    () => transformFilterFormToQuery(filter),
    [filter],
  );

  // Fetching vendors balance summary report based on the given query.
  const {
    data: vendorBalanceSummary,
    isLoading: isVendorsBalanceLoading,
    isFetching: isVendorsBalanceFetching,
    refetch,
  } = useVendorsBalanceSummaryReport(httpQuery, {
    placeholderData: keepPreviousData,
  });

  // Provider.
  const provider: VendorsBalanceSummaryContextValue = {
    vendorBalanceSummary,
    isVendorsBalanceLoading,
    isVendorsBalanceFetching,
    refetch,
    httpQuery,
  };

  return (
    <FinancialReportPage name={'vendors-balance-summary'}>
      <VendorsBalanceSummaryContext.Provider value={provider} {...props} />
    </FinancialReportPage>
  );
}

/** Reads the vendor balance report and its active filters. */
const useVendorsBalanceSummaryContext =
  (): VendorsBalanceSummaryContextValue => {
    const ctx = useContext(VendorsBalanceSummaryContext);
    if (!ctx) {
      throw new Error(
        'useVendorsBalanceSummaryContext must be used within a VendorsBalanceSummaryProvider',
      );
    }
    return ctx;
  };

export { VendorsBalanceSummaryProvider, useVendorsBalanceSummaryContext };
