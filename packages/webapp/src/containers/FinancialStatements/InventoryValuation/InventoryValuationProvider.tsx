import React, { createContext, useContext, useMemo } from 'react';
import { transformFilterFormToQuery } from '../common';
import { FinancialReportPage } from '../FinancialReportPage';
import type { InventoryValuationTableQuery } from '@bigcapital/sdk-ts';
import { useInventoryValuationTable } from '@/hooks/query';

type UseInventoryValuationTableResult = ReturnType<
  typeof useInventoryValuationTable
>;

type InventoryValuationContextValue = {
  inventoryValuation: UseInventoryValuationTableResult['data'];
  isFetching: boolean;
  isLoading: boolean;
  refetchSheet: UseInventoryValuationTableResult['refetch'];
  httpQuery: InventoryValuationTableQuery;
};

type InventoryValuationProviderProps = {
  query: Record<string, unknown>;
  children?: React.ReactNode;
};

const InventoryValuationContext = createContext<
  InventoryValuationContextValue | undefined
>(undefined);

/**
 * Inventory valuation sheet provider.
 */
function InventoryValuationProvider({
  query,
  ...props
}: InventoryValuationProviderProps) {
  // Share the transformed filters between the table, PDF and spreadsheet exports.
  const httpQuery = useMemo<InventoryValuationTableQuery>(
    () => transformFilterFormToQuery(query),
    [query],
  );

  const {
    data: inventoryValuation,
    isFetching,
    isLoading,
    refetch,
  } = useInventoryValuationTable(httpQuery, {
    placeholderData: (previousData) => previousData,
  });

  // Provider data.
  const provider: InventoryValuationContextValue = {
    inventoryValuation,
    isLoading,
    isFetching,
    refetchSheet: refetch,
    httpQuery,
  };

  return (
    <FinancialReportPage name={'inventory-valuation'}>
      <InventoryValuationContext.Provider value={provider} {...props} />
    </FinancialReportPage>
  );
}

/** Reads the current inventory valuation report and its request filters. */
const useInventoryValuationContext = (): InventoryValuationContextValue => {
  const ctx = useContext(InventoryValuationContext);
  if (!ctx) {
    throw new Error(
      'useInventoryValuationContext must be used within an InventoryValuationProvider',
    );
  }
  return ctx;
};

export { InventoryValuationProvider, useInventoryValuationContext };
