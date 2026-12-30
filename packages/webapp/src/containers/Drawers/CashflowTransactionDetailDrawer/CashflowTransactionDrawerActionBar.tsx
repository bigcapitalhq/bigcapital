import {
  Button,
  Classes,
  NavbarGroup,
  Intent,
  Callout,
} from '@blueprintjs/core';
import { LockIcon, TrashIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React from 'react';
import { useCashflowTransactionDrawerContext } from './CashflowTransactionDrawerProvider';
import { FormattedMessage as T, DrawerActionsBar } from '@/components';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import {
  withAlertActions,
  WithAlertActionsProps,
} from '@/containers/Alert/withAlertActions';
import { BankUpdateButton } from '@/containers/Banking/BankUpdate/BankUpdateButton';
import {
  getBankFeedAction,
  useUnmatchBankTransaction,
} from '@/containers/CashFlow/transactionActions';
import { useAbilityContext } from '@/hooks/utils';

type CashflowTransactionDrawerActionBarInnerProps = WithAlertActionsProps;

/**
 * Offers only the action that applies to the current bank feed link.
 */
function CashflowTransactionDrawerActionBarInner({
  openAlert,
}: CashflowTransactionDrawerActionBarInnerProps) {
  const { cashflowTransaction, isCashflowTransactionFetching } =
    useCashflowTransactionDrawerContext();
  const { unmatch, isPending } = useUnmatchBankTransaction();
  const ability = useAbilityContext();

  if (!cashflowTransaction || isCashflowTransactionFetching) return null;
  const {
    id,
    status,
    uncategorizedTransactionId,
    hasBankUpdate,
    hasAcknowledgedBankUpdate,
  } = cashflowTransaction;
  const review = ability.can(CashflowAction.View, AbilitySubject.Cashflow) &&
    uncategorizedTransactionId != null &&
    (hasBankUpdate || hasAcknowledgedBankUpdate) && (
      <BankUpdateButton id={uncategorizedTransactionId} />
    );
  if (cashflowTransaction.isReconciled) {
    return (
      <Callout icon={<LockIcon />}>
        <T id="banking.reconciliation.error.BANK_RECONCILIATION_TRANSACTION_LOCKED" />
        {review}
      </Callout>
    );
  }
  const canDelete = ability.can(CashflowAction.Delete, AbilitySubject.Cashflow);
  const feedAction = canDelete ? getBankFeedAction(cashflowTransaction) : null;
  const canDeleteManual =
    canDelete && status === 'manual' && uncategorizedTransactionId == null;
  if (!review && !feedAction && !canDeleteManual) return null;

  /**
   * Asks for confirmation before deleting a manually entered transaction.
   */
  const handleDelete = () => {
    openAlert('account-transaction-delete', { referenceId: id });
  };

  /**
   * Uses the original feed entry to undo the entire categorization.
   */
  const handleUncategorize = () => {
    openAlert('cashflow-tranaction-uncategorize', {
      uncategorizedTransactionId,
    });
  };

  /**
   * Removes the feed link without deleting the matched transaction.
   */
  const handleUnmatch = () => {
    if (uncategorizedTransactionId != null) unmatch(uncategorizedTransactionId);
  };

  return (
    <DrawerActionsBar>
      <NavbarGroup>
        {review}
        {canDeleteManual && (
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id="delete" />}
            intent={Intent.DANGER}
            onClick={handleDelete}
          />
        )}
        {feedAction?.type === 'uncategorize' && (
          <Button
            text={<T id="cash_flow_transaction.uncategorize" />}
            onClick={handleUncategorize}
            className={Classes.MINIMAL}
          />
        )}
        {feedAction?.type === 'unmatch' && (
          <Button
            text={<T id="cash_flow_transaction.unmatch" />}
            onClick={handleUnmatch}
            loading={isPending}
            className={Classes.MINIMAL}
          />
        )}
      </NavbarGroup>
    </DrawerActionsBar>
  );
}

export const CashflowTransactionDrawerActionBar = FF.pipe(
  CashflowTransactionDrawerActionBarInner,
  withAlertActions,
);
