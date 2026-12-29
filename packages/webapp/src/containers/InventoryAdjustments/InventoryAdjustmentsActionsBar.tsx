import {
  Alignment,
  Button,
  NavbarDivider,
  NavbarGroup,
} from '@blueprintjs/core';
import { ArrowsCwIcon } from '@blueprintjs/icons/next';
import { useQueryClient } from '@tanstack/react-query';
import { useInventoryAdjustmentsContext } from './InventoryAdjustmentsProvider';
import { DashboardActionsBar, DashboardSearchButton } from '@/components';
import { inventoryAdjustmentsKeys } from '@/hooks/query/inventory-adjustments';

interface InventoryAdjustmentsActionsBarProps {
  searchKeyword: string;
  onSearchChange: (searchKeyword: string) => void;
}

export function InventoryAdjustmentsActionsBar({
  searchKeyword,
  onSearchChange,
}: InventoryAdjustmentsActionsBarProps) {
  const queryClient = useQueryClient();
  const { isAdjustmentsFetching } = useInventoryAdjustmentsContext();

  return (
    <DashboardActionsBar>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={onSearchChange}
          isLoading={isAdjustmentsFetching}
        />
        <NavbarDivider />
        <Button
          minimal
          icon={<ArrowsCwIcon />}
          onClick={() =>
            queryClient.invalidateQueries({
              queryKey: inventoryAdjustmentsKeys.all(),
            })
          }
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}
