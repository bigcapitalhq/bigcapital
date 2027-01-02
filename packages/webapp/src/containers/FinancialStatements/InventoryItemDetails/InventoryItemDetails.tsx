import * as FF from 'fp-ts/function';
import moment from 'moment';
import React, { useEffect } from 'react';
import {
  InventoryItemDetailsLoadingBar,
  InventoryItemDetailsAlerts,
} from './components';
import { InventoryItemDetailsActionsBar } from './InventoryItemDetailsActionsBar';
import { InventoryItemDetailsBody } from './InventoryItemDetailsBody';
import { InventoryItemDetailsDialogs } from './InventoryItemDetailsDialogs';
import { InventoryItemDetailsHeader } from './InventoryItemDetailsHeader';
import { InventoryItemDetailsProvider } from './InventoryItemDetailsProvider';
import { useInventoryItemDetailsQuery } from './utils';
import {
  withInventoryItemDetailsActions,
  WithInventoryItemDetailsActionsProps,
} from './withInventoryItemDetailsActions';
import { FinancialStatement, DashboardPageContent } from '@/components';

interface InventoryItemDetailsProps {
  toggleInventoryItemDetailsFilterDrawer: WithInventoryItemDetailsActionsProps['toggleInventoryItemDetailsFilterDrawer'];
}

/**
 * inventory item details.
 */
function InventoryItemDetailsInner({
  //#withInventoryItemDetailsActions
  toggleInventoryItemDetailsFilterDrawer: toggleFilterDrawer,
}: InventoryItemDetailsProps) {
  const { query, setLocationQuery } = useInventoryItemDetailsQuery();

  // Handle filter submit.
  const handleFilterSubmit = (filter: Record<string, unknown>) => {
    const _filter = {
      ...filter,
      fromDate: moment(filter.fromDate as string).format('YYYY-MM-DD'),
      toDate: moment(filter.toDate as string).format('YYYY-MM-DD'),
    };
    setLocationQuery({ ..._filter });
  };
  // Handle number format submit.
  const handleNumberFormatSubmit = (values: Record<string, unknown>) => {
    setLocationQuery({
      ...query,
      numberFormat: values,
    });
  };
  // Close the report header once the browser leave the page.
  useEffect(() => () => toggleFilterDrawer(false), [toggleFilterDrawer]);

  return (
    <InventoryItemDetailsProvider query={query}>
      <InventoryItemDetailsActionsBar
        reportSettings={query}
        numberFormat={query.numberFormat as Record<string, unknown>}
        onNumberFormatSubmit={handleNumberFormatSubmit}
      />
      <InventoryItemDetailsLoadingBar />
      <InventoryItemDetailsAlerts />

      <DashboardPageContent>
        <FinancialStatement
          numberFormat={query.numberFormat as Record<string, unknown>}
        >
          <InventoryItemDetailsHeader
            pageFilter={query}
            onSubmitFilter={handleFilterSubmit}
          />
          <InventoryItemDetailsBody />
        </FinancialStatement>
      </DashboardPageContent>

      <InventoryItemDetailsDialogs />
    </InventoryItemDetailsProvider>
  );
}

export const InventoryItemDetails = FF.pipe(
  InventoryItemDetailsInner,
  withInventoryItemDetailsActions,
);
