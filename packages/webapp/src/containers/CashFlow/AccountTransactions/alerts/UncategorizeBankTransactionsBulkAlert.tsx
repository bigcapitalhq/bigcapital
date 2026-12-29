import { Intent, Alert } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import { showBankTransactionError } from '../../transactionActions';
import { withBankingActions } from '../../withBankingActions';
import type { WithBankingActionsProps } from '../../withBankingActions';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import type { WithAlertStoreConnectProps } from '@/containers/Alert/withAlertStoreConnect';
import { AppToaster } from '@/components';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withAlertStoreConnect } from '@/containers/Alert/withAlertStoreConnect';
import { useUncategorizeTransactionsBulkAction } from '@/hooks/query/banking';

interface UncategorizeBankTransactionsBulkAlertProps
  extends Pick<WithAlertActionsProps, 'closeAlert'>,
    Pick<WithBankingActionsProps, 'resetCategorizedTransactionsSelected'>,
    WithAlertStoreConnectProps {
  name: string;
}

/**
 * Confirms undoing the selected bank transaction categorizations.
 */
function UncategorizeBankTransactionsBulkAlertInner({
  name,

  // #withAlertStoreConnect
  isOpen,
  payload,

  // #withAlertActions
  closeAlert,

  // #withBankingActions
  resetCategorizedTransactionsSelected,
}: UncategorizeBankTransactionsBulkAlertProps) {
  const { mutateAsync: uncategorizeTransactions, isPending: isLoading } =
    useUncategorizeTransactionsBulkAction();

  const uncategorizeTransactionsIds = (payload?.uncategorizeTransactionsIds ??
    []) as number[];

  /**
   * Dismisses the confirmation and preserves the current selection.
   */
  const handleCancel = () => {
    closeAlert(name);
  };

  /**
   * Clears the selected transactions only after the entire request succeeds.
   */
  const handleConfirm = async () => {
    try {
      await uncategorizeTransactions({ ids: uncategorizeTransactionsIds });
      AppToaster.show({
        message: intl.get('cash_flow_transaction.uncategorized.bulk'),
        intent: Intent.SUCCESS,
      });
      resetCategorizedTransactionsSelected();
    } catch (error) {
      showBankTransactionError(error);
    } finally {
      closeAlert(name);
    }
  };

  return (
    <Alert
      cancelButtonText={intl.get('cancel')}
      confirmButtonText={intl.get('cash_flow_transaction.uncategorize')}
      intent={Intent.DANGER}
      isOpen={isOpen}
      onCancel={handleCancel}
      loading={isLoading}
      onConfirm={handleConfirm}
    >
      <p>{intl.get('cash_flow_transaction.uncategorize.bulk_confirm')}</p>
    </Alert>
  );
}

export const UncategorizeBankTransactionsBulkAlert = FF.pipe(
  UncategorizeBankTransactionsBulkAlertInner,
  withBankingActions,
  withAlertActions,
  withAlertStoreConnect(),
);
