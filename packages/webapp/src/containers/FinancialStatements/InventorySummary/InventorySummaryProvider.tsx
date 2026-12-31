import { createContext, useContext, useMemo } from 'react';
import { transformFilterFormToQuery } from '../common';
import { FinancialReportPage } from '../FinancialReportPage';
import type { InventorySummaryTableQuery } from '@bigcapital/sdk-ts';
import { useInventorySummaryTable } from '@/hooks/query';

type UseInventorySummaryTableResult = ReturnType<
  typeof useInventorySummaryTable
>;

type InventorySummaryContextValue = {
  inventorySummary: UseInventorySummaryTableResult['data'];
  isFetching: boolean;
  isLoading: boolean;
  refetchSheet: UseInventorySummaryTableResult['refetch'];
  httpQuery: InventorySummaryTableQuery;
};

interface InventorySummaryProviderProps {
  query: Record<string, unknown>;
  children?: React.ReactNode;
}

const InventorySummaryContext = createContext<
  InventorySummaryContextValue | undefined
>(undefined);

/** Shares the inventory summary and its request filters with the table and exports. */
function InventorySummaryProvider({
  query,
  ...props
}: InventorySummaryProviderProps) {
  // Transform the sheet filters into the inventory summary request.
  const httpQuery = useMemo<InventorySummaryTableQuery>(
    () => transformFilterFormToQuery(query),
    [query],
  );

  const {
    data: inventorySummary,
    isFetching,
    isLoading,
    refetch,
  } = useInventorySummaryTable(httpQuery, {
    placeholderData: (previousData) => previousData,
  });

  const provider: InventorySummaryContextValue = {
    inventorySummary,
    isFetching,
    isLoading,
    refetchSheet: refetch,
    httpQuery,
  };
  return (
    <FinancialReportPage name={'inventory-summary'}>
      <InventorySummaryContext.Provider value={provider} {...props} />
    </FinancialReportPage>
  );
}

/** Reads the active inventory summary and its export filters. */
const useInventorySummaryContext = (): InventorySummaryContextValue => {
  const ctx = useContext(InventorySummaryContext);
  if (!ctx) throw new Error('InventorySummaryContext is not provided');
  return ctx;
};

export { InventorySummaryProvider, useInventorySummaryContext };
