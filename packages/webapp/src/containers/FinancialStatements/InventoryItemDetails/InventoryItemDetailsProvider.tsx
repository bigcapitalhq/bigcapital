import React, { createContext, useContext, useMemo } from 'react';
import { transformFilterFormToQuery } from '../common';
import { FinancialReportPage } from '../FinancialReportPage';
import type { InventoryItemDetailsTableQuery } from '@bigcapital/sdk-ts';
import { useInventoryItemDetailsReport } from '@/hooks/query';

type UseInventoryItemDetailsReportResult = ReturnType<
  typeof useInventoryItemDetailsReport
>;

type InventoryItemDetailsContextValue = {
  inventoryItemDetails: UseInventoryItemDetailsReportResult['data'];
  isInventoryItemDetailsFetching: boolean;
  isInventoryItemDetailsLoading: boolean;
  inventoryItemDetailsRefetch: UseInventoryItemDetailsReportResult['refetch'];
  httpQuery: InventoryItemDetailsTableQuery;
  query: Record<string, unknown>;
};

type InventoryItemDetailsProviderProps = {
  query: Record<string, unknown>;
  children?: React.ReactNode;
};

const InventoryItemDetailsContext = createContext<
  InventoryItemDetailsContextValue | undefined
>(undefined);

/**
 * Inventory item details provider.
 */
function InventoryItemDetailsProvider({
  query,
  ...props
}: InventoryItemDetailsProviderProps) {
  // Share the inventory item details HTTP query between the table and exports.
  const requestQuery = useMemo<InventoryItemDetailsTableQuery>(
    () => transformFilterFormToQuery(query),
    [query],
  );

  // Fetch the inventory item details report for the selected filters.
  const {
    data: inventoryItemDetails,
    isFetching: isInventoryItemDetailsFetching,
    isLoading: isInventoryItemDetailsLoading,
    refetch: inventoryItemDetailsRefetch,
  } = useInventoryItemDetailsReport(requestQuery, {
    placeholderData: (previousData) => previousData,
  });

  const provider: InventoryItemDetailsContextValue = {
    inventoryItemDetails,
    isInventoryItemDetailsFetching,
    isInventoryItemDetailsLoading,
    inventoryItemDetailsRefetch,
    query,
    httpQuery: requestQuery,
  };

  return (
    <FinancialReportPage name={'inventory-item-details'}>
      <InventoryItemDetailsContext.Provider value={provider} {...props} />
    </FinancialReportPage>
  );
}

const useInventoryItemDetailsContext = (): InventoryItemDetailsContextValue => {
  const ctx = useContext(InventoryItemDetailsContext);
  if (!ctx) {
    throw new Error(
      'useInventoryItemDetailsContext must be used within an InventoryItemDetailsProvider',
    );
  }
  return ctx;
};

export { InventoryItemDetailsProvider, useInventoryItemDetailsContext };
