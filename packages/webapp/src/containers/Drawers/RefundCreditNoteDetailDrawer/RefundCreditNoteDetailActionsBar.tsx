import { Button, NavbarGroup, Classes, Intent } from '@blueprintjs/core';
import { TrashIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React from 'react';
import { useRefundCreditNoteDrawerContext } from './RefundCreditNoteDrawerProvider';
import { DrawerActionsBar, FormattedMessage as T, Can } from '@/components';
import { CreditNoteAction, AbilitySubject } from '@/constants/abilityOption';
import {
  withAlertActions,
  WithAlertActionsProps,
} from '@/containers/Alert/withAlertActions';

type RefundCreditNoteDetailActionsBarInnerProps = WithAlertActionsProps;

/**
 * Refund credit note actions bar.
 */
function RefundCreditNoteDetailActionsBarInner({
  // #withAlertActions
  openAlert,
}: RefundCreditNoteDetailActionsBarInnerProps) {
  const { refundTransactionId } = useRefundCreditNoteDrawerContext();

  // Handle delete refund credit.
  const handleDeleteRefundCreditNote = () => {
    openAlert('refund-credit-delete', { creditNoteId: refundTransactionId });
  };

  return (
    <Can I={CreditNoteAction.Delete} a={AbilitySubject.CreditNote}>
      <DrawerActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleDeleteRefundCreditNote}
          />
        </NavbarGroup>
      </DrawerActionsBar>
    </Can>
  );
}

export const RefundCreditNoteDetailActionsBar = FF.pipe(
  RefundCreditNoteDetailActionsBarInner,
  withAlertActions,
);
