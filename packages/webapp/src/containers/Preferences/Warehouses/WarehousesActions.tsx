import { Button, Intent } from '@blueprintjs/core';
import { PlusIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React from 'react';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import { FeatureCan, FormattedMessage as T } from '@/components';
import { Features } from '@/constants';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';

interface WarehousesActionsProps extends WithDialogActionsProps {}

function WarehousesActionsInner({
  openDialog,
}: WarehousesActionsProps): React.ReactElement {
  const handleClickNewWarehouse = () => {
    openDialog('warehouse-form');
  };

  return (
    <React.Fragment>
      <FeatureCan feature={Features.Warehouses}>
        <Button
          icon={<PlusIcon size={12} />}
          onClick={handleClickNewWarehouse}
          intent={Intent.PRIMARY}
        >
          <T id={'warehouses.label.new_warehouse'} />
        </Button>
      </FeatureCan>
    </React.Fragment>
  );
}

export const WarehousesActions = FF.pipe(
  WarehousesActionsInner,
  withDialogActions,
);
