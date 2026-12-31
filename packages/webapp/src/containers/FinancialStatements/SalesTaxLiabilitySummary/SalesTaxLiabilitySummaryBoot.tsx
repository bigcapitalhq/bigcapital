import { keepPreviousData } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { FinancialReportPage } from '../FinancialReportPage';
import type { SalesTaxLiabilityTableQuery } from '@bigcapital/sdk-ts';
import type { ReactNode } from 'react';
import { useSalesTaxLiabilitySummary } from '@/hooks/query';

type UseSalesTaxLiabilitySummaryResult = ReturnType<
  typeof useSalesTaxLiabilitySummary
>;

interface SalesTaxLiabilitySummaryContextValue {
  salesTaxLiabilitySummary: UseSalesTaxLiabilitySummaryResult['data'];
  refetchSalesTaxLiabilitySummary: UseSalesTaxLiabilitySummaryResult['refetch'];
  isFetching: boolean;
  isLoading: boolean;
  query: SalesTaxLiabilityTableQuery;
}

interface SalesTaxLiabilitySummaryBootProps {
  query: SalesTaxLiabilityTableQuery;
  children?: ReactNode;
}

const SalesTaxLiabilitySummaryContext = createContext<
  SalesTaxLiabilitySummaryContextValue | undefined
>(undefined);

/** Shares the selected dates, accounting basis and number format across the report and exports. */
function SalesTaxLiabilitySummaryBoot({
  query,
  ...props
}: SalesTaxLiabilitySummaryBootProps) {
  // The SDK serializes the report filters when fetching the sales tax summary.
  const {
    data: salesTaxLiabilitySummary,
    isFetching,
    isLoading,
    refetch,
  } = useSalesTaxLiabilitySummary(query, { placeholderData: keepPreviousData });

  const provider: SalesTaxLiabilitySummaryContextValue = {
    salesTaxLiabilitySummary,
    refetchSalesTaxLiabilitySummary: refetch,
    isFetching,
    isLoading,
    query,
  };

  return (
    <FinancialReportPage name={'sales-tax-liability-summary'}>
      <SalesTaxLiabilitySummaryContext.Provider value={provider} {...props} />
    </FinancialReportPage>
  );
}

/** Reads the active sales tax summary and the query used to fetch it. */
const useSalesTaxLiabilitySummaryContext =
  (): SalesTaxLiabilitySummaryContextValue => {
    const ctx = useContext(SalesTaxLiabilitySummaryContext);
    if (!ctx)
      throw new Error(
        'useSalesTaxLiabilitySummaryContext must be used within a SalesTaxLiabilitySummaryBoot',
      );
    return ctx;
  };

export { SalesTaxLiabilitySummaryBoot, useSalesTaxLiabilitySummaryContext };
