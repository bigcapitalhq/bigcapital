import * as FF from 'fp-ts/function';
import React from 'react';
import { InventoryAdjustmentListDrawers } from './InventoryAdjustmentListDrawers';
import { InventoryAdjustmentsActionsBar } from './InventoryAdjustmentsActionsBar';
import { InventoryAdjustmentsProvider } from './InventoryAdjustmentsProvider';
import { InventoryAdjustmentTable } from './InventoryAdjustmentTable';
import { withInventoryAdjustmentActions } from './withInventoryAdjustmentActions';
import { withInventoryAdjustments } from './withInventoryAdjustments';
import type { WithInventoryAdjustmentActionsProps } from './withInventoryAdjustmentActions';
import type { WithInventoryAdjustmentsProps } from './withInventoryAdjustments';
import { DashboardPageContent } from '@/components';
import { transformTableStateToQuery } from '@/utils';

interface InventoryAdjustmentListInnerProps
  extends Pick<WithInventoryAdjustmentsProps, 'inventoryAdjustmentTableState'>,
    Pick<
      WithInventoryAdjustmentActionsProps,
      'setInventoryAdjustmentTableState'
    > {}

/**
 * Inventory Adjustment List.
 */
function InventoryAdjustmentListInner({
  // #withInventoryAdjustments
  inventoryAdjustmentTableState,
  setInventoryAdjustmentTableState,
}: InventoryAdjustmentListInnerProps) {
  return (
    <InventoryAdjustmentsProvider
      query={transformTableStateToQuery(inventoryAdjustmentTableState)}
    >
      <InventoryAdjustmentsActionsBar
        searchKeyword={inventoryAdjustmentTableState.searchKeyword ?? ''}
        onSearchChange={(searchKeyword) =>
          setInventoryAdjustmentTableState({ searchKeyword })
        }
      />
      <InventoryAdjustmentListDrawers />

      <DashboardPageContent>
        <InventoryAdjustmentTable />
      </DashboardPageContent>
    </InventoryAdjustmentsProvider>
  );
}

export const InventoryAdjustmentList = FF.pipe(
  InventoryAdjustmentListInner,
  withInventoryAdjustmentActions,
  withInventoryAdjustments(({ inventoryAdjustmentTableState }) => ({
    inventoryAdjustmentTableState,
  })),
);
