import { Alert, Intent } from '@blueprintjs/core';
import { TrashIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import { AppToaster, FormattedHTMLMessage } from '@/components';
import { DRAWERS } from '@/constants/drawers';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withAlertStoreConnect } from '@/containers/Alert/withAlertStoreConnect';
import { showBankTransactionError } from '@/containers/CashFlow/transactionActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useDeleteCashflowTransaction } from '@/hooks/query';

interface AccountDeleteTransactionAlertPayload {
  referenceId: number;
}

interface AccountDeleteTransactionAlertProps
  extends WithAlertActionsProps,
    WithDrawerActionsProps {
  name: string;
  isOpen: boolean;
  payload: AccountDeleteTransactionAlertPayload;
}

/**
 * Account delete transaction alert.
 */
function AccountDeleteTransactionAlertInner({
  name,
  isOpen,
  payload: { referenceId },
  closeAlert,
  closeDrawer,
}: AccountDeleteTransactionAlertProps): React.ReactElement {
  const { mutateAsync: deleteTransactionMutate, isPending: isLoading } =
    useDeleteCashflowTransaction();

  /**
   * Dismisses the confirmation without changing the transaction.
   */
  const handleCancelDeleteAlert = () => {
    closeAlert(name);
  };

  /**
   * Closes the drawer only when the server confirms the deletion.
   */
  const handleConfirmDelete = async () => {
    try {
      await deleteTransactionMutate(referenceId);
      AppToaster.show({
        message: intl.get('cash_flow_transaction.delete.alert_message'),
        intent: Intent.SUCCESS,
      });
      closeDrawer(DRAWERS.CASHFLOW_TRNASACTION_DETAILS);
    } catch (error) {
      showBankTransactionError(error);
    } finally {
      closeAlert(name);
    }
  };

  return (
    <Alert
      cancelButtonText={intl.get('cancel')}
      confirmButtonText={intl.get('delete')}
      icon={<TrashIcon />}
      intent={Intent.DANGER}
      isOpen={isOpen}
      onCancel={handleCancelDeleteAlert}
      onConfirm={handleConfirmDelete}
      loading={isLoading}
    >
      <p>
        <FormattedHTMLMessage
          id={
            'cash_flow_transaction_once_delete_this_transaction_you_will_able_to_restore_it'
          }
        />
      </p>
    </Alert>
  );
}

export const AccountDeleteTransactionAlert = FF.pipe(
  AccountDeleteTransactionAlertInner,
  withDrawerActions,
  withAlertActions,
  withAlertStoreConnect(),
);
