import {
  Button,
  Menu,
  MenuItem,
  Popover,
  PopoverInteractionKind,
  Position,
} from '@blueprintjs/core';
import { DotsThreeIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React from 'react';
import { useItemDetailDrawerContext } from './ItemDetailDrawerProvider';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import { Can, T } from '@/components';
import {
  AbilitySubject,
  InventoryAdjustmentAction,
} from '@/constants/abilityOption';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';

interface ItemDetailActionsMoreBtnInnerProps
  extends Pick<WithDialogActionsProps, 'openDialog'> {}

/**
 * Item details more actions menu.
 */
const ItemDetailActionsMoreBtnInner = ({
  openDialog,
}: ItemDetailActionsMoreBtnInnerProps) => {
  const { itemId, item } = useItemDetailDrawerContext();

  if (!item || item.type !== 'inventory') return null;

  const handleInventoryAdjustment = () => {
    openDialog('inventory-adjustment', { itemId });
  };

  return (
    <Popover
      minimal={true}
      interactionKind={PopoverInteractionKind.CLICK}
      position={Position.BOTTOM_LEFT}
      modifiers={{
        offset: { options: { offset: [0, 4] } },
      }}
      content={
        <Menu>
          <Can
            I={InventoryAdjustmentAction.Edit}
            a={AbilitySubject.InventoryAdjustment}
          >
            <MenuItem
              text={<T id={'item.view_drawer.make_adjustment'} />}
              onClick={handleInventoryAdjustment}
            />
          </Can>
        </Menu>
      }
    >
      <Button
        icon={<DotsThreeIcon style={{ transform: 'rotate(90deg)' }} />}
        minimal={true}
      />
    </Popover>
  );
};

export const ItemDetailActionsMoreBtn = FF.pipe(
  ItemDetailActionsMoreBtnInner,
  withDialogActions,
);
