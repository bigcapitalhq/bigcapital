import {
  Button,
  NavbarGroup,
  Classes,
  NavbarDivider,
  Intent,
} from '@blueprintjs/core';
import {
  ArrowUpIcon,
  EnvelopeIcon,
  PencilIcon,
  PrinterIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { useCreditNoteDetailDrawerContext } from './CreditNoteDetailDrawerProvider';
import { CreditNoteMenuItem } from './utils';
import { DrawerActionsBar, Can, FormattedMessage as T, If } from '@/components';
import { CreditNoteAction, AbilitySubject } from '@/constants/abilityOption';
import { DRAWERS } from '@/constants/drawers';
import {
  withAlertActions,
  WithAlertActionsProps,
} from '@/containers/Alert/withAlertActions';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import {
  withDrawerActions,
  WithDrawerActionsProps,
} from '@/containers/Drawer/withDrawerActions';

interface CreditNoteDetailActionsBarInnerProps
  extends WithDialogActionsProps,
    WithAlertActionsProps,
    WithDrawerActionsProps {}

/**
 * Credit note detail actions bar.
 */
function CreditNoteDetailActionsBarInner({
  // #withDialogActions
  openDialog,

  // #withAlertActions
  openAlert,

  // #withDrawerActions
  closeDrawer,
  openDrawer,
}: CreditNoteDetailActionsBarInnerProps) {
  const { creditNoteId, creditNote } = useCreditNoteDetailDrawerContext();

  const history = useHistory();

  if (!creditNote) {
    return null;
  }

  // Handle edit credit note.
  const handleEditCreditNote = () => {
    history.push(`/credit-notes/${creditNoteId}/edit`);
    closeDrawer(DRAWERS.CREDIT_NOTE_DETAILS);
  };

  const handleRefundCreditNote = () => {
    openDialog('refund-credit-note', { creditNoteId });
  };

  // Handle delete credit note.
  const handleDeleteCreditNote = () => {
    openAlert('credit-note-delete', { creditNoteId });
  };

  const handleReconcileCreditNote = () => {
    openDialog('reconcile-credit-note', { creditNoteId });
  };

  // Handle print credit note.
  const handlePrintCreditNote = () => {
    openDialog('credit-note-pdf-preview', { creditNoteId });
  };

  // Handle send mail of credit note.
  const handleSendMailCreditNote = () => {
    openDrawer(DRAWERS.CREDIT_NOTE_SEND_MAIL, { creditNoteId });
  };

  return (
    <DrawerActionsBar>
      <NavbarGroup>
        <Can I={CreditNoteAction.Edit} a={AbilitySubject.CreditNote}>
          <Button
            className={Classes.MINIMAL}
            icon={<PencilIcon />}
            text={<T id={'credit_note.action.edit_credit_note'} />}
            onClick={handleEditCreditNote}
          />
          <NavbarDivider />
        </Can>
        <Can I={CreditNoteAction.Refund} a={AbilitySubject.CreditNote}>
          <If condition={!creditNote.isClosed && !creditNote.isDraft}>
            <Button
              className={Classes.MINIMAL}
              icon={<ArrowUpIcon size={18} />}
              text={<T id={'refund'} />}
              onClick={handleRefundCreditNote}
            />
            <NavbarDivider />
          </If>
        </Can>
        <Can I={CreditNoteAction.View} a={AbilitySubject.CreditNote}>
          <Button
            className={Classes.MINIMAL}
            icon={<PrinterIcon />}
            text={<T id={'print'} />}
            onClick={handlePrintCreditNote}
          />
          <If condition={!!creditNote.isPublished && !creditNote.isClosed}>
            <Can I={CreditNoteAction.Edit} a={AbilitySubject.CreditNote}>
              <Button
                className={Classes.MINIMAL}
                icon={<EnvelopeIcon />}
                text={<T id={'credit_note.action.send_mail'} />}
                onClick={handleSendMailCreditNote}
              />
            </Can>
          </If>
        </Can>
        <Can I={CreditNoteAction.Delete} a={AbilitySubject.CreditNote}>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleDeleteCreditNote}
          />
        </Can>
        <Can I={CreditNoteAction.Edit} a={AbilitySubject.CreditNote}>
          <If condition={!!creditNote.isPublished && !creditNote.isClosed}>
            <NavbarDivider />
            <CreditNoteMenuItem
              payload={{
                onReconcile: handleReconcileCreditNote,
              }}
            />
          </If>
        </Can>
      </NavbarGroup>
    </DrawerActionsBar>
  );
}

export const CreditNoteDetailActionsBar = FF.pipe(
  CreditNoteDetailActionsBarInner,
  withDrawerActions,
  withAlertActions,
  withDialogActions,
);
