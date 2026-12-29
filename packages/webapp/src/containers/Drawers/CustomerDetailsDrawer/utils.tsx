import {
  Button,
  Popover,
  PopoverInteractionKind,
  Position,
  MenuItem,
  Menu,
} from '@blueprintjs/core';
import { DotsThreeIcon } from '@blueprintjs/icons/next';
import { FormattedMessage as T } from '@/components';

export interface CustomerMoreMenuItemPayload {
  onEditOpeningBalance: () => void;
}

interface CustomerMoreMenuItemProps {
  payload: CustomerMoreMenuItemPayload;
}

/**
 *  Customer more actions menu items.
 */
export function CustomerMoreMenuItem({
  payload: { onEditOpeningBalance },
}: CustomerMoreMenuItemProps) {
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
          <MenuItem
            text={<T id={'customer.drawer.action.edit_opening_balance'} />}
            onClick={onEditOpeningBalance}
          />
        </Menu>
      }
    >
      <Button
        icon={<DotsThreeIcon style={{ transform: 'rotate(90deg)' }} />}
        minimal={true}
      />
    </Popover>
  );
}
