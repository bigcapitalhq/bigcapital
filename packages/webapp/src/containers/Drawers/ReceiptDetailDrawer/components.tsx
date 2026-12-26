import {
  Button,
  Popover,
  PopoverInteractionKind,
  Position,
  MenuItem,
  Menu,
  Intent,
  Tag,
} from '@blueprintjs/core';
import { DotsThreeIcon } from '@blueprintjs/icons/next';
import React from 'react';
import type { ReceiptDetail } from './ReceiptDetailDrawerProvider';
import { Choose, T, FeatureCan } from '@/components';
import { Features } from '@/constants/features';

interface ReceiptDetailsStatusProps {
  receipt: ReceiptDetail;
}

interface ReceiptMoreMenuItemsPayload {
  onNotifyViaSMS: () => void;
}

interface ReceiptMoreMenuItemsProps {
  payload: ReceiptMoreMenuItemsPayload;
}

/**
 * Receipt details status.
 */
export function ReceiptDetailsStatus({ receipt }: ReceiptDetailsStatusProps) {
  return (
    <Choose>
      <Choose.When condition={receipt.isClosed}>
        <Tag round={true} intent={Intent.SUCCESS}>
          <T id={'closed'} />
        </Tag>
      </Choose.When>

      <Choose.Otherwise>
        <Tag intent={Intent.WARNING} round={true}>
          <T id={'draft'} />
        </Tag>
      </Choose.Otherwise>
    </Choose>
  );
}

export function ReceiptMoreMenuItems({ payload }: ReceiptMoreMenuItemsProps) {
  const { onNotifyViaSMS } = payload;

  return (
    <Popover
      minimal={true}
      content={
        <Menu>
          <FeatureCan feature={Features.SmsNotifications}>
            <MenuItem
              onClick={onNotifyViaSMS}
              text={<T id={'notify_via_sms.dialog.notify_via_sms'} />}
            />
          </FeatureCan>
        </Menu>
      }
      interactionKind={PopoverInteractionKind.CLICK}
      position={Position.BOTTOM_LEFT}
      modifiers={{
        offset: { options: { offset: [0, 4] } },
      }}
    >
      <Button
        icon={<DotsThreeIcon style={{ transform: 'rotate(90deg)' }} />}
        minimal={true}
      />
    </Popover>
  );
}
